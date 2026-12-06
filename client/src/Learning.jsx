import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, ClipboardCheck, Image, MessageCircle, Pencil, Send, Trash2, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { apiRequest } from "./api.js";

const assignmentFormSchema = z.object({
  courseId: z.string().min(1, "Choose a course."),
  moduleId: z.string(),
  title: z.string().trim().min(2, "Enter a project title.").max(160),
  instructions: z.string().trim().min(2, "Enter project instructions.").max(5000),
  dueAt: z.string(),
  status: z.enum(["draft", "published"]),
});

function ErrorMessage({ children }) {
  return children ? <span className="field-error" role="alert">{children}</span> : null;
}

function localDateTime(value) {
  if (!value) return "No deadline";
  return new Date(value).toLocaleString();
}

function dateTimeInput(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function ProjectImage({ endpoint, label }) {
  const [imageUrl, setImageUrl] = useState("");
  const imageQuery = useMutation({
    mutationFn: () => apiRequest(endpoint, { responseType: "blob" }),
    onSuccess: (blob) => setImageUrl(URL.createObjectURL(blob)),
  });

  useEffect(() => () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);

  return (
    <div className="project-image-viewer">
      {!imageUrl ? (
        <button className="text-button" disabled={imageQuery.isPending} onClick={() => imageQuery.mutate()} type="button">
          <Image size={14} aria-hidden="true" />
          {imageQuery.isPending ? "Loading image…" : label}
        </button>
      ) : (
        <>
          <img alt={label} src={imageUrl} />
          <button className="text-button" onClick={() => {
            URL.revokeObjectURL(imageUrl);
            setImageUrl("");
          }} type="button">Close image</button>
        </>
      )}
      {imageQuery.isError && <p className="form-alert" role="alert">{imageQuery.error.message}</p>}
    </div>
  );
}

function SubmissionReviewCard({ submission, onReview }) {
  const [feedback, setFeedback] = useState(submission.feedback ?? "");
  const [grade, setGrade] = useState(submission.grade ?? "");
  const [formError, setFormError] = useState("");

  function review(status) {
    if (!feedback.trim()) {
      setFormError("Enter feedback for the student.");
      return;
    }
    if (status === "graded" && (grade === "" || Number(grade) < 0 || Number(grade) > 100)) {
      setFormError("Enter a grade from 0 to 100.");
      return;
    }
    setFormError("");
    onReview(submission.id, {
      status,
      feedback,
      ...(status === "graded" ? { grade: Number(grade) } : {}),
    });
  }

  return (
    <article className="submission-review-card">
      <header>
        <div>
          <strong>{submission.student?.fullName ?? "Deleted student"}</strong>
          <small>{submission.student?.admissionNumber ?? "Admission unavailable"} · Version {submission.version}</small>
        </div>
        <span className={`status-tag status-${submission.status}`}>{submission.status.replaceAll("_", " ")}</span>
      </header>
      <p className="submission-comment">{submission.studentComment || "No comment from the student."}</p>
      <ProjectImage
        endpoint={`/admin/learning/submissions/${submission.id}/image`}
        label="View submitted image"
      />
      {submission.status === "submitted" ? (
        <div className="review-form">
          <label className="field">
            <span>Grade <small>0–100</small></span>
            <input max="100" min="0" onChange={(event) => setGrade(event.target.value)} step="0.1" type="number" value={grade} />
          </label>
          <label className="field">
            <span>Feedback</span>
            <textarea maxLength="3000" onChange={(event) => setFeedback(event.target.value)} required rows="3" value={feedback} />
          </label>
          {formError && <p className="form-alert" role="alert">{formError}</p>}
          <div className="review-actions">
            <button className="button button-primary" onClick={() => review("graded")} type="button">Grade project</button>
            <button className="button button-secondary" onClick={() => review("revision_requested")} type="button">Request revision</button>
          </div>
        </div>
      ) : (
        <div className="previous-review">
          {submission.grade !== undefined && <strong>Grade: {submission.grade}/100</strong>}
          <p>{submission.feedback || "No feedback recorded."}</p>
        </div>
      )}
      {submission.version > 1 && (
        <SubmissionVersionHistory
          currentVersion={submission.version}
          endpoint={`/admin/learning/submissions/${submission.id}/versions`}
          imageEndpointPrefix="/admin/learning/submissions"
        />
      )}
    </article>
  );
}

function SubmissionVersionHistory({ endpoint, imageEndpointPrefix, currentVersion }) {
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const versionsQuery = useQuery({
    queryKey: ["submission-versions", endpoint, page],
    queryFn: () => apiRequest(`${endpoint}?page=${page}&limit=100`),
    enabled: expanded,
  });
  const previousVersions = versionsQuery.data?.submissions
    ?.filter((submission) => submission.version < currentVersion) ?? [];

  return (
    <div className="version-history">
      <button className="text-button" onClick={() => setExpanded((value) => !value)} type="button">
        {expanded ? "Hide earlier versions" : "View earlier versions"}
      </button>
      {expanded && (versionsQuery.isLoading ? <p className="course-empty">Loading version history…</p>
        : versionsQuery.isError ? <p className="form-alert" role="alert">{versionsQuery.error.message}</p>
          : previousVersions.length === 0 ? <p className="course-empty">No earlier versions.</p>
            : previousVersions.map((version) => (
              <article className="version-history-item" key={version.id}>
                <div>
                  <strong>Version {version.version}</strong>
                  <span>{new Date(version.submittedAt).toLocaleString()} · {version.status.replaceAll("_", " ")}</span>
                  {version.grade !== undefined && <span>Grade: {version.grade}/100</span>}
                  {version.feedback && <p>{version.feedback}</p>}
                </div>
                <ProjectImage
                  endpoint={`${imageEndpointPrefix}/${version.id}/image`}
                  label={`View version ${version.version} image`}
                />
              </article>
            )))}
      {expanded && versionsQuery.data?.pagination?.pages > 1 && (
        <div className="version-history-pagination">
          <button className="text-button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Previous</button>
          <span>Page {page} of {versionsQuery.data.pagination.pages}</span>
          <button
            className="text-button"
            disabled={page >= versionsQuery.data.pagination.pages}
            onClick={() => setPage((value) => value + 1)}
            type="button"
          >Next</button>
        </div>
      )}
    </div>
  );
}

function AdminAssignmentCard({ assignment, onReview, onEdit }) {
  const [expanded, setExpanded] = useState(false);
  const submissionsQuery = useQuery({
    queryKey: ["admin", "assignment-submissions", assignment.id],
    queryFn: () => apiRequest(`/admin/learning/assignments/${assignment.id}/submissions`),
    enabled: expanded,
  });
  const queryClient = useQueryClient();

  return (
    <article className="panel assignment-panel">
      <div className="assignment-heading">
        <div>
          <span className={`status-tag status-${assignment.status}`}>{assignment.status}</span>
          <h3>{assignment.title}</h3>
          <p>{assignment.courseTitle}{assignment.moduleTitle ? ` · ${assignment.moduleTitle}` : ""}</p>
          <small>Deadline: {localDateTime(assignment.dueAt)}</small>
        </div>
        <div className="assignment-actions">
          <button className="button button-secondary" onClick={() => onEdit(assignment)} type="button">
            <Pencil size={14} /> Edit
          </button>
          <button className="button button-secondary" onClick={() => setExpanded((value) => !value)} type="button">
            {expanded ? "Hide submissions" : `Review submissions (${assignment.submissionCount})`}
          </button>
        </div>
      </div>
      <p className="assignment-instructions">{assignment.instructions}</p>
      {expanded && (
        <section className="submission-review-list">
          <h4>Latest student submissions</h4>
          {submissionsQuery.isLoading ? (
            <p className="course-empty">Loading submissions…</p>
          ) : submissionsQuery.isError ? (
            <p className="form-alert" role="alert">{submissionsQuery.error.message}</p>
          ) : submissionsQuery.data.submissions.length === 0 ? (
            <p className="course-empty">No submissions yet.</p>
          ) : (
            submissionsQuery.data.submissions.map((submission) => (
              <SubmissionReviewCard
                key={submission.id}
                onReview={async (id, values) => {
                  await onReview(id, values);
                  await queryClient.invalidateQueries({ queryKey: ["admin", "assignment-submissions", assignment.id] });
                }}
                submission={submission}
              />
            ))
          )}
        </section>
      )}
    </article>
  );
}

export function AdminAssignmentManagement() {
  const [editingAssignment, setEditingAssignment] = useState(null);
  const queryClient = useQueryClient();
  const coursesQuery = useQuery({
    queryKey: ["admin", "course-options"],
    queryFn: () => apiRequest("/admin/courses?page=1&limit=100"),
  });
  const assignmentsQuery = useQuery({
    queryKey: ["admin", "assignments"],
    queryFn: () => apiRequest("/admin/learning/assignments?page=1&limit=100"),
  });
  const courses = coursesQuery.data?.courses ?? [];
  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm({
    resolver: zodResolver(assignmentFormSchema),
    defaultValues: { courseId: "", moduleId: "", title: "", instructions: "", dueAt: "", status: "draft" },
  });
  const selectedCourse = courses.find((course) => course.id === watch("courseId"));
  const saveAssignment = useMutation({
    mutationFn: ({ id, values }) => apiRequest(
      id ? `/admin/learning/assignments/${id}` : "/admin/learning/assignments",
      {
      method: id ? "PATCH" : "POST",
      body: {
        ...values,
        dueAt: values.dueAt ? new Date(values.dueAt).toISOString() : "",
      },
      },
    ),
    onSuccess: async () => {
      reset({ courseId: "", moduleId: "", title: "", instructions: "", dueAt: "", status: "draft" });
      setEditingAssignment(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "assignments"] });
    },
  });
  const reviewSubmission = useMutation({
    mutationFn: ({ id, values }) => apiRequest(`/admin/learning/submissions/${id}/review`, {
      method: "PATCH",
      body: values,
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "assignments"] }),
  });

  return (
    <section className="admin-content">
      <div className="section-heading">
        <div>
          <p className="eyebrow">PRACTICAL WORK</p>
          <h2>Projects and submissions</h2>
          <p>Students submit one image file. Review their work, grade it, or request a revision.</p>
        </div>
        <span className="count-chip">{assignmentsQuery.data?.pagination?.total ?? "—"} projects</span>
      </div>
      <form className="panel learning-form" id="assignment-form" onSubmit={handleSubmit((values) => {
        saveAssignment.reset();
        saveAssignment.mutate({ id: editingAssignment?.id, values });
      })}>
        <h3>{editingAssignment ? "Edit project" : "Create a project"}</h3>
        <label className="field">
          <span>Course</span>
          <select {...register("courseId", { onChange: () => setValue("moduleId", "") })}>
            <option value="">Select a course</option>
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}{course.status === "draft" ? " (draft)" : ""}</option>)}
          </select>
          <ErrorMessage>{errors.courseId?.message}</ErrorMessage>
        </label>
        <label className="field">
          <span>Module <small>Optional</small></span>
          <select {...register("moduleId")}>
            <option value="">No specific module</option>
            {selectedCourse?.modules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Project title</span>
          <input maxLength="160" {...register("title")} />
          <ErrorMessage>{errors.title?.message}</ErrorMessage>
        </label>
        <label className="field">
          <span>Instructions</span>
          <textarea maxLength="5000" rows="4" {...register("instructions")} />
          <ErrorMessage>{errors.instructions?.message}</ErrorMessage>
        </label>
        <div className="learning-form-row">
          <label className="field">
            <span>Deadline <small>Optional</small></span>
            <input type="datetime-local" {...register("dueAt")} />
          </label>
          <label className="field">
            <span>Visibility</span>
            <select {...register("status")}>
              <option value="draft">Save as draft</option>
              <option disabled={selectedCourse?.status !== "published"} value="published">Publish to enrolled students</option>
            </select>
          </label>
        </div>
        {saveAssignment.isError && <p className="form-alert" role="alert">{saveAssignment.error.message}</p>}
        <div className="review-actions">
          <button className="button button-primary" disabled={saveAssignment.isPending} type="submit">
            {saveAssignment.isPending ? "Saving…" : editingAssignment ? "Save changes" : "Create project"}
          </button>
          {editingAssignment && (
            <button className="button button-secondary" onClick={() => {
              setEditingAssignment(null);
              reset({ courseId: "", moduleId: "", title: "", instructions: "", dueAt: "", status: "draft" });
              saveAssignment.reset();
            }} type="button"><X size={14} /> Cancel edit</button>
          )}
        </div>
      </form>

      <div className="learning-list">
        {assignmentsQuery.isLoading ? <p className="empty-state">Loading projects…</p>
          : assignmentsQuery.isError ? <p className="form-alert" role="alert">{assignmentsQuery.error.message}</p>
            : assignmentsQuery.data.assignments.length === 0 ? <p className="empty-state">No projects created yet.</p>
              : assignmentsQuery.data.assignments.map((assignment) => (
                <AdminAssignmentCard
                  assignment={assignment}
                  key={assignment.id}
                  onEdit={(item) => {
                    setEditingAssignment(item);
                    reset({
                      courseId: item.courseId,
                      moduleId: item.moduleId ?? "",
                      title: item.title,
                      instructions: item.instructions,
                      dueAt: dateTimeInput(item.dueAt),
                      status: item.status,
                    });
                    saveAssignment.reset();
                    document.getElementById("assignment-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  onReview={async (id, values) => {
                    await reviewSubmission.mutateAsync({ id, values });
                  }}
                />
              ))}
      </div>
      {reviewSubmission.isError && <p className="form-alert" role="alert">{reviewSubmission.error.message}</p>}
    </section>
  );
}

function StudentAssignmentCard({ assignment, onSubmit }) {
  const submission = assignment.submission;
  const [formError, setFormError] = useState("");
  const [uploading, setUploading] = useState(false);
  const isClosed = assignment.dueAt && new Date(assignment.dueAt) <= new Date();

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("image");
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!(file instanceof File) || !allowedTypes.includes(file.type) || file.size >= 10 * 1024 * 1024) {
      setFormError("Choose a JPEG, PNG, or WebP image smaller than 10 MB.");
      return;
    }
    setFormError("");
    setUploading(true);
    try {
      await onSubmit(assignment.id, file, String(values.get("comment") ?? ""));
      form.reset();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setUploading(false);
    }
  }

  const statusLabel = {
    submitted: "Awaiting teacher review",
    revision_requested: "Revision requested",
    graded: "Reviewed",
  };

  return (
    <article className="panel assignment-panel student-assignment">
      <div className="assignment-heading">
        <div>
          <span className="course-kicker">{assignment.courseTitle}{assignment.moduleTitle ? ` · ${assignment.moduleTitle}` : ""}</span>
          <h3>{assignment.title}</h3>
          <small>Deadline: {localDateTime(assignment.dueAt)}</small>
        </div>
        {submission && <span className={`status-tag status-${submission.status}`}>{statusLabel[submission.status]}</span>}
      </div>
      <p className="assignment-instructions">{assignment.instructions}</p>
      {submission && (
        <div className="student-feedback">
          <p><strong>Submission:</strong> Version {submission.version} · {new Date(submission.submittedAt).toLocaleString()}</p>
          {submission.grade !== undefined && <p><strong>Grade:</strong> {submission.grade}/100</p>}
          {submission.feedback && <p><strong>Teacher feedback:</strong> {submission.feedback}</p>}
          {submission.status !== "submitted" && (
            <ProjectImage endpoint={`/student/learning/submissions/${submission.id}/image`} label="View my submitted image" />
          )}
          {submission.version > 1 && (
            <SubmissionVersionHistory
              currentVersion={submission.version}
              endpoint={`/student/learning/assignments/${assignment.id}/submissions/versions`}
              imageEndpointPrefix="/student/learning/submissions"
            />
          )}
        </div>
      )}
      {(!submission || submission.status === "revision_requested") && !isClosed && (
        <form className="submission-upload-form" onSubmit={submit}>
          <label className="field">
            <span>{submission ? "Upload revised project image" : "Upload project image"}</span>
            <input accept="image/jpeg,image/png,image/webp" name="image" required type="file" />
          </label>
          <label className="field">
            <span>Comment <small>Optional</small></span>
            <textarea maxLength="1000" name="comment" rows="2" />
          </label>
          {formError && <p className="form-alert" role="alert">{formError}</p>}
          <button className="button button-primary" disabled={uploading} type="submit">
            {uploading ? "Submitting…" : "Submit for teacher review"}
          </button>
        </form>
      )}
      {isClosed && !submission && <p className="form-alert">The submission deadline has passed.</p>}
    </article>
  );
}

export function StudentAssignments() {
  const queryClient = useQueryClient();
  const assignmentsQuery = useQuery({
    queryKey: ["student", "assignments"],
    queryFn: () => apiRequest("/student/learning/assignments"),
  });
  const submitImage = async (assignmentId, file, comment) => {
    const query = new URLSearchParams({ comment });
    await apiRequest(`/student/learning/assignments/${assignmentId}/submissions?${query}`, {
      method: "POST",
      rawBody: file,
      headers: { "Content-Type": file.type },
    });
    await queryClient.invalidateQueries({ queryKey: ["student", "assignments"] });
  };
  const assignments = assignmentsQuery.data?.assignments ?? [];

  return (
    <section className="admin-content">
      <div className="section-heading">
        <div><p className="eyebrow">PRACTICAL WORK</p><h2>My projects</h2><p>Submit an image and follow its review status.</p></div>
        <span className="count-chip">{assignments.length} projects</span>
      </div>
      {assignmentsQuery.isLoading ? <p className="empty-state">Loading projects…</p>
        : assignmentsQuery.isError ? <p className="form-alert" role="alert">{assignmentsQuery.error.message}</p>
          : assignments.length === 0 ? <p className="empty-state">No published projects are assigned to your courses yet.</p>
            : <div className="learning-list">{assignments.map((assignment) => (
              <StudentAssignmentCard assignment={assignment} key={assignment.id} onSubmit={submitImage} />
            ))}</div>}
    </section>
  );
}

export function AdminScheduleManagement() {
  const [editingSchedule, setEditingSchedule] = useState(null);
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState("");
  const [now, setNow] = useState(Date.now());
  const scheduleFormRef = useRef(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const coursesQuery = useQuery({
    queryKey: ["admin", "course-options"],
    queryFn: () => apiRequest("/admin/courses?page=1&limit=100"),
  });
  const schedulesQuery = useQuery({
    queryKey: ["admin", "schedules"],
    queryFn: () => apiRequest("/admin/learning/schedules?page=1&limit=100"),
  });
  const saveSchedule = useMutation({
    mutationFn: ({ id, values }) => apiRequest(
      id ? `/admin/learning/schedules/${id}` : "/admin/learning/schedules",
      { method: id ? "PATCH" : "POST", body: values },
    ),
    onSuccess: async (_data, variables) => {
      if (!variables.id) scheduleFormRef.current?.reset();
      setEditingSchedule(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "schedules"] });
    },
  });
  const removeSchedule = useMutation({
    mutationFn: (id) => apiRequest(`/admin/learning/schedules/${id}`, { method: "DELETE" }),
    onSuccess: async (_data, id) => {
      if (editingSchedule?.id === id) setEditingSchedule(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "schedules"] });
    },
  });
  const markScheduleDone = useMutation({
    mutationFn: (id) => apiRequest(`/admin/learning/schedules/${id}/done`, { method: "PATCH", body: {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "schedules"] }),
  });

  function submitSchedule(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const startsAt = String(values.get("startsAt") ?? "");
    const endsAt = String(values.get("endsAt") ?? "");
    if (!startsAt || !endsAt || new Date(endsAt) <= new Date(startsAt)) {
      setFormError("Enter a valid start and end time; the end must be later.");
      return;
    }
    setFormError("");
    saveSchedule.mutate({
      id: editingSchedule?.id,
      values: {
        courseId: String(values.get("courseId") ?? ""),
        title: String(values.get("title") ?? ""),
        description: String(values.get("description") ?? ""),
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
      },
    });
  }

  const schedules = schedulesQuery.data?.schedules ?? [];
  return (
    <section className="admin-content">
      <div className="section-heading">
        <div><p className="eyebrow">LEARNING CALENDAR</p><h2>Schedules</h2><p>Create course sessions visible to enrolled students.</p></div>
        <span className="count-chip">{schedules.length} sessions</span>
      </div>
      <form
        className="panel learning-form"
        id="schedule-form"
        key={editingSchedule?.id ?? "new"}
        onSubmit={submitSchedule}
        ref={scheduleFormRef}
      >
        <h3><CalendarDays size={18} /> {editingSchedule ? "Edit scheduled session" : "Add a scheduled session"}</h3>
        <label className="field">
          <span>Course</span>
          <select defaultValue={editingSchedule?.courseId ?? ""} name="courseId" required>
            <option value="">Select a course</option>
            {(coursesQuery.data?.courses ?? []).map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </label>
        <label className="field"><span>Session title</span><input defaultValue={editingSchedule?.title ?? ""} maxLength="160" minLength="2" name="title" required /></label>
        <label className="field"><span>Description <small>Optional</small></span><textarea defaultValue={editingSchedule?.description ?? ""} maxLength="2000" name="description" rows="2" /></label>
        <div className="learning-form-row">
          <label className="field"><span>Starts</span><input defaultValue={dateTimeInput(editingSchedule?.startsAt)} name="startsAt" required type="datetime-local" /></label>
          <label className="field"><span>Ends</span><input defaultValue={dateTimeInput(editingSchedule?.endsAt)} name="endsAt" required type="datetime-local" /></label>
        </div>
        {formError && <p className="form-alert" role="alert">{formError}</p>}
        {saveSchedule.isError && <p className="form-alert" role="alert">{saveSchedule.error.message}</p>}
        <div className="review-actions">
          <button className="button button-primary" disabled={saveSchedule.isPending} type="submit">
            {saveSchedule.isPending ? "Saving…" : editingSchedule ? "Save changes" : "Add schedule"}
          </button>
          {editingSchedule && (
            <button className="button button-secondary" onClick={() => {
              setEditingSchedule(null);
              saveSchedule.reset();
              setFormError("");
            }} type="button"><X size={14} /> Cancel edit</button>
          )}
        </div>
      </form>
      {schedulesQuery.isLoading ? <p className="empty-state">Loading schedules…</p>
        : schedulesQuery.isError ? <p className="form-alert" role="alert">{schedulesQuery.error.message}</p>
          : schedules.length === 0 ? <p className="empty-state">No sessions scheduled yet.</p>
            : <div className="learning-list">{schedules.map((schedule) => (
              <article className={`panel schedule-card ${schedule.status === "done" ? "schedule-card-done" : ""}`} key={schedule.id}>
                <div>
                  <span className="course-kicker">{schedule.courseTitle}</span>
                  {schedule.status === "done" && <span className="status-tag status-done">Done</span>}
                  <h3>{schedule.title}</h3>
                  <p>{schedule.description}</p>
                </div>
                <p><strong>{localDateTime(schedule.startsAt)}</strong><span> to </span><strong>{localDateTime(schedule.endsAt)}</strong></p>
                <div className="assignment-actions">
                  {schedule.status !== "done" && (new Date(schedule.endsAt).getTime() <= now ? (
                    <button
                      className="button button-secondary"
                      disabled={markScheduleDone.isPending}
                      onClick={() => markScheduleDone.mutate(schedule.id)}
                      type="button"
                    ><ClipboardCheck size={14} /> Mark done</button>
                  ) : <span className="schedule-completion-hint">Mark done after the session ends.</span>)}
                  {schedule.status !== "done" && (
                    <button className="button button-secondary" onClick={() => {
                      setEditingSchedule(schedule);
                      setFormError("");
                      saveSchedule.reset();
                      document.getElementById("schedule-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }} type="button"><Pencil size={14} /> Edit</button>
                  )}
                  <button className="text-button text-button-danger" onClick={() => {
                    if (window.confirm(`Delete the schedule "${schedule.title}"?`)) removeSchedule.mutate(schedule.id);
                  }} type="button"><Trash2 size={14} /> Delete schedule</button>
                </div>
              </article>
            ))}</div>}
      {markScheduleDone.isError && <p className="form-alert" role="alert">{markScheduleDone.error.message}</p>}
      {removeSchedule.isError && <p className="form-alert" role="alert">{removeSchedule.error.message}</p>}
    </section>
  );
}

export function StudentSchedule() {
  const schedulesQuery = useQuery({
    queryKey: ["student", "schedules"],
    queryFn: () => apiRequest("/student/learning/schedules"),
    refetchInterval: 30_000,
  });
  const schedules = schedulesQuery.data?.schedules ?? [];
  return (
    <section className="admin-content">
      <div className="section-heading">
        <div><p className="eyebrow">LEARNING CALENDAR</p><h2>My schedule</h2><p>Sessions for your enrolled courses.</p></div>
        <span className="count-chip">{schedules.length} sessions</span>
      </div>
      {schedulesQuery.isLoading ? <p className="empty-state">Loading schedule…</p>
        : schedulesQuery.isError ? <p className="form-alert" role="alert">{schedulesQuery.error.message}</p>
          : schedules.length === 0 ? <p className="empty-state">No sessions have been scheduled for your courses.</p>
            : <div className="learning-list">{schedules.map((schedule) => (
              <article className={`panel schedule-card ${schedule.status === "done" ? "schedule-card-done" : ""}`} key={schedule.id}>
                <div>
                  <span className="course-kicker">{schedule.courseTitle}</span>
                  {schedule.status === "done" && <span className="status-tag status-done">Done</span>}
                  <h3>{schedule.title}</h3>
                  <p>{schedule.description}</p>
                </div>
                <p><strong>{localDateTime(schedule.startsAt)}</strong><span> to </span><strong>{localDateTime(schedule.endsAt)}</strong></p>
              </article>
            ))}</div>}
    </section>
  );
}

function QuestionComposer({ courseId, role, parentId, onSent }) {
  const [message, setMessage] = useState("");
  const send = useMutation({
    mutationFn: () => apiRequest(
      `${role === "admin" ? "/admin/learning" : "/student/learning"}/courses/${courseId}/questions`,
      { method: "POST", body: { message, parentId: parentId ?? "" } },
    ),
    onSuccess: () => {
      setMessage("");
      onSent();
    },
  });

  return (
    <form className="question-composer" onSubmit={(event) => {
      event.preventDefault();
      if (message.trim()) send.mutate();
    }}>
      <label className="sr-only" htmlFor={`question-${courseId}-${parentId ?? "new"}`}>{parentId ? "Reply" : "Ask a question"}</label>
      <textarea
        id={`question-${courseId}-${parentId ?? "new"}`}
        maxLength="2000"
        onChange={(event) => setMessage(event.target.value)}
        placeholder={parentId ? "Write a reply…" : "Ask your question…"}
        rows="2"
        value={message}
      />
      <button className="button button-primary" disabled={send.isPending || !message.trim()} type="submit">
        <Send size={14} /> {send.isPending ? "Sending…" : parentId ? "Reply" : "Ask"}
      </button>
      {send.isError && <p className="form-alert" role="alert">{send.error.message}</p>}
    </form>
  );
}

function CourseQuestionThread({ courseId, role }) {
  const queryClient = useQueryClient();
  const routePrefix = role === "admin" ? "/admin/learning" : "/student/learning";
  const questionsQuery = useQuery({
    queryKey: [role, "course-questions", courseId],
    queryFn: () => apiRequest(`${routePrefix}/courses/${courseId}/questions`),
    enabled: Boolean(courseId),
    refetchInterval: 4000,
    refetchIntervalInBackground: false,
  });
  const messages = questionsQuery.data?.messages ?? [];
  const roots = messages.filter((message) => !message.parentId);
  const refresh = () => queryClient.invalidateQueries({ queryKey: [role, "course-questions", courseId] });

  return (
    <section className="question-workspace">
      <p className="question-refresh-note"><MessageCircle size={14} /> Messages refresh every few seconds.</p>
      {role === "student" && <QuestionComposer courseId={courseId} onSent={refresh} role={role} />}
      {questionsQuery.isLoading ? <p className="empty-state">Loading questions…</p>
        : questionsQuery.isError ? <p className="form-alert" role="alert">{questionsQuery.error.message}</p>
          : roots.length === 0 ? <p className="empty-state">No questions yet. Start the conversation.</p>
            : <div className="question-threads">{roots.map((root) => {
              const replies = messages.filter((message) => message.parentId === root.id);
              return (
                <article className="question-thread" key={root.id}>
                  <div className="question-message">
                    <span className={`message-role message-role-${root.authorRole}`}>{root.authorRole === "admin" ? "Instructor" : "Student"}</span>
                    <strong>{root.authorName}</strong>
                    <time>{new Date(root.createdAt).toLocaleString()}</time>
                    <p>{root.message}</p>
                  </div>
                  {replies.map((reply) => (
                    <div className="question-message question-reply" key={reply.id}>
                      <span className={`message-role message-role-${reply.authorRole}`}>{reply.authorRole === "admin" ? "Instructor" : "Student"}</span>
                      <strong>{reply.authorName}</strong>
                      <time>{new Date(reply.createdAt).toLocaleString()}</time>
                      <p>{reply.message}</p>
                    </div>
                  ))}
                  <QuestionComposer courseId={courseId} onSent={refresh} parentId={root.id} role={role} />
                </article>
              );
            })}</div>}
    </section>
  );
}

export function CourseQuestions({ role }) {
  const coursesQuery = useQuery({
    queryKey: [role, "question-courses"],
    queryFn: () => apiRequest(role === "admin" ? "/admin/courses?page=1&limit=100" : "/student/courses"),
  });
  const courses = role === "admin"
    ? coursesQuery.data?.courses ?? []
    : coursesQuery.data?.courses ?? [];
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const courseId = selectedCourseId || courses[0]?.id || "";

  return (
    <section className="admin-content">
      <div className="section-heading">
        <div><p className="eyebrow">COURSE DISCUSSION</p><h2>Questions and answers</h2><p>Ask questions and get instructor replies in your course space.</p></div>
      </div>
      {coursesQuery.isLoading ? <p className="empty-state">Loading courses…</p>
        : coursesQuery.isError ? <p className="form-alert" role="alert">{coursesQuery.error.message}</p>
          : courses.length === 0 ? <p className="empty-state">No courses are available for discussion.</p>
            : <>
              <label className="question-course-picker">
                <span>Course</span>
                <select onChange={(event) => setSelectedCourseId(event.target.value)} value={courseId}>
                  {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                </select>
              </label>
              <CourseQuestionThread courseId={courseId} role={role} />
            </>}
    </section>
  );
}
