import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowDownUp,
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Component, startTransition, Suspense, lazy, useEffect, useState } from "react";
import { useController, useForm } from "react-hook-form";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { z } from "zod";
import { apiRequest } from "./api.js";

const AdminAssignmentManagement = lazy(() => import("./Learning.jsx")
  .then((module) => ({ default: module.AdminAssignmentManagement })));
const AdminScheduleManagement = lazy(() => import("./Learning.jsx")
  .then((module) => ({ default: module.AdminScheduleManagement })));
const CourseQuestions = lazy(() => import("./Learning.jsx")
  .then((module) => ({ default: module.CourseQuestions })));
const StudentAssignments = lazy(() => import("./Learning.jsx")
  .then((module) => ({ default: module.StudentAssignments })));
const StudentSchedule = lazy(() => import("./Learning.jsx")
  .then((module) => ({ default: module.StudentSchedule })));

const loginSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your DAVEX ID."),
  password: z.string().min(1, "Enter your password."),
});
const activationSchema = z.object({
  admissionNumber: z.string().trim().toUpperCase().regex(
    /^DVL-\d{4}-(?:\d{3}[A-Z]|\d{6,})$/,
    "Enter the admission number provided by your administrator.",
  ),
  activationCode: z.string().trim().min(32, "Enter the activation code provided by your administrator."),
  password: z.string()
    .min(4, "Use at least 4 characters.")
    .max(72, "Password must be 72 characters or fewer.")
    .regex(/[a-z]/, "Include a lowercase letter.")
    .regex(/[A-Z]/, "Include an uppercase letter.")
    .regex(/[0-9]/, "Include a number.")
    .regex(/[^A-Za-z0-9\s]/, "Include a special character.")
    .refine((value) => new TextEncoder().encode(value).length <= 72, "Password must be 72 bytes or fewer."),
  confirmPassword: z.string(),
}).refine((value) => value.password === value.confirmPassword, {
  path: ["confirmPassword"],
  message: "Passwords do not match.",
});

const passwordResetSchema = z.object({
  admissionNumber: z.string().trim().toUpperCase().regex(
    /^DVL-\d{4}-(?:\d{3}[A-Z]|\d{6,})$/,
    "Enter the admission number provided by your administrator.",
  ),
  resetCode: z.string().trim().min(32, "Enter the reset code provided by your administrator."),
  password: activationSchema.shape.password,
  confirmPassword: z.string(),
}).refine((value) => value.password === value.confirmPassword, {
  path: ["confirmPassword"],
  message: "Passwords do not match.",
});

const studentSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the learner's full name.").max(120),
  phone: z.string().trim().min(6, "Enter a valid phone number.").max(30),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email address.")]).optional(),
});

const courseFormSchema = z.object({
  title: z.string().trim().min(2, "Enter a course name.").max(120),
  description: z.string().trim().max(2000, "Description is too long."),
});

const statusNames = {
  active: "Active",
  pending_activation: "Pending activation",
  suspended: "Suspended",
};
const brandLogoPath = import.meta.env.VITE_BRAND_LOGO_PATH;

function formatAdmissionNumber(value, force = false) {
  const normalized = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const looksLikeAdmissionNumber = /^DVL/.test(normalized) || "DVL".startsWith(normalized);
  if (!force && !looksLikeAdmissionNumber) {
    return value;
  }

  const prefix = normalized.slice(0, 3);
  let formatted = prefix;
  if (normalized.length >= 3) {
    formatted += "-";
    formatted += normalized.slice(3, 7);
  }
  if (normalized.length >= 7) {
    formatted += "-";
    formatted += normalized.slice(7);
  }
  return formatted;
}

function caretAfterCharacters(value, characterCount) {
  let position = 0;
  let seen = 0;
  while (position < value.length && seen < characterCount) {
    if (/[A-Z0-9]/i.test(value[position])) {
      seen += 1;
    }
    position += 1;
  }
  while (value[position] === "-") {
    position += 1;
  }
  return position;
}

function AdmissionNumberField({ control, name, forceFormat = false, ...props }) {
  const { field } = useController({ control, name });

  function updateValue(input, nextValue, charactersBeforeCaret) {
    const formatted = formatAdmissionNumber(nextValue, forceFormat);
    field.onChange(formatted);
    requestAnimationFrame(() => {
      const position = caretAfterCharacters(formatted, charactersBeforeCaret);
      input.setSelectionRange(position, position);
    });
  }

  function handleChange(event) {
    const input = event.currentTarget;
    const charactersBeforeCaret = input.value
      .slice(0, input.selectionStart ?? input.value.length)
      .replace(/[^A-Z0-9]/gi, "").length;
    updateValue(input, input.value, charactersBeforeCaret);
  }

  function handleKeyDown(event) {
    const input = event.currentTarget;
    const caret = input.selectionStart;
    if (
      event.key === "Backspace"
      && caret === input.selectionEnd
      && caret > 0
      && input.value[caret - 1] === "-"
    ) {
      event.preventDefault();
      const nextValue = input.value.slice(0, caret - 2) + input.value.slice(caret);
      const charactersBeforeCaret = nextValue
        .slice(0, caret - 2)
        .replace(/[^A-Z0-9]/gi, "").length;
      updateValue(input, nextValue, charactersBeforeCaret);
    }
  }

  return (
    <input
      {...field}
      {...props}
      autoCapitalize="characters"
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      spellCheck="false"
      value={field.value ?? ""}
    />
  );
}

function routeForUser(user) {
  return user?.role === "admin" ? "/admin" : "/student";
}

function LoadingPage() {
  return (
    <main className="loading-page" aria-live="polite">
      <span className="loading-mark" />
      <p>Loading DAVEX LEARN…</p>
    </main>
  );
}

function FieldError({ children }) {
  return children ? <span className="field-error" role="alert">{children}</span> : null;
}

function Brand() {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <Link aria-label="DAVEX LEARN home" className="brand" to="/">
      {brandLogoPath && !logoFailed
        ? <img alt="DAVEX" className="brand-logo" onError={() => setLogoFailed(true)} src={brandLogoPath} />
        : <span><small>LEARN</small></span>}
    </Link>
  );
}

class WorkspaceErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="empty-state error-state" role="alert">
          <strong>This section could not be loaded.</strong>
          <span>Refresh the application and try again.</span>
          <button className="button button-secondary" onClick={() => window.location.reload()} type="button">
            Reload application
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}

function AuthLayout({ children, eyebrow, title, description }) {
  return (
    <main className="auth-page">
      <header className="auth-topbar"><Brand /></header>
      <section className="auth-content">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="auth-description">{description}</p>
        <Suspense fallback={<div className="empty-state">Loading workspace…</div>}>
          {children}
        </Suspense>
      </section>
      <footer className="auth-footer">Practical learning <span>·</span> Measurable growth.</footer>
    </main>
  );
}

function LoginPage({ onLogin }) {
  const navigate = useNavigate();
  const [formError, setFormError] = useState("");
  const { register, control, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });
  const login = useMutation({
    mutationFn: (values) => apiRequest("/auth/login", { method: "POST", body: values }),
    onSuccess: ({ user }) => {
      onLogin(user);
      navigate(routeForUser(user), { replace: true });
    },
    onError: (error) => setFormError(error.message),
  });

  return (
    <AuthLayout
      eyebrow="WELCOME BACK"
      title="Sign in to keep learning."
      description="Enter your DAVEX ID to continue."
    >
      <form className="form-card" onSubmit={handleSubmit((values) => {
        setFormError("");
        login.mutate(values);
      })}>
        <label className="field">
          <span>DAVEX ID</span>
          <AdmissionNumberField
            autoComplete="username"
            control={control}
            name="identifier"
            placeholder="DVL"
          />
          <FieldError>{errors.identifier?.message}</FieldError>
        </label>
        <label className="field">
          <span>Password</span>
          <input autoComplete="current-password" type="password" {...register("password")} />
          <FieldError>{errors.password?.message}</FieldError>
        </label>
        {formError && <p className="form-alert" role="alert">{formError}</p>}
        <button className="button button-primary button-full" disabled={login.isPending} type="submit">
          {login.isPending ? "Signing in…" : "Sign in"}
        </button>
        <p className="form-footnote">
          First time here? <Link to="/activate">Activate your account</Link>
          <span className="form-link-separator">·</span>
          <Link to="/reset-password">Reset password</Link>
        </p>
      </form>
    </AuthLayout>
  );
}

function ActivationPage({ onLogin }) {
  const navigate = useNavigate();
  const [formError, setFormError] = useState("");
  const { register, control, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(activationSchema),
    defaultValues: { admissionNumber: "", activationCode: "", password: "", confirmPassword: "" },
  });
  const activate = useMutation({
    mutationFn: ({ confirmPassword, ...body }) => apiRequest("/auth/activate", { method: "POST", body }),
    onSuccess: ({ user }) => {
      onLogin(user);
      navigate(routeForUser(user), { replace: true });
    },
    onError: (error) => setFormError(error.message),
  });

  return (
    <AuthLayout
      eyebrow="GET STARTED"
      title="Activate your account."
      description="Enter the admission number and one-time activation code your administrator gave you."
    >
      <form className="form-card" onSubmit={handleSubmit((values) => {
        setFormError("");
        activate.mutate(values);
      })}>
        <label className="field">
          <span>DAVEX admission number</span>
          <AdmissionNumberField
            autoComplete="username"
            control={control}
            forceFormat
            name="admissionNumber"
            placeholder="DVL"
          />
          <FieldError>{errors.admissionNumber?.message}</FieldError>
        </label>
        <label className="field">
          <span>One-time activation code</span>
          <input autoComplete="one-time-code" {...register("activationCode")} />
          <FieldError>{errors.activationCode?.message}</FieldError>
        </label>
        <label className="field">
          <span>Create password</span>
          <input autoComplete="new-password" type="password" {...register("password")} />
          <small>At least 4 characters, with uppercase and lowercase letters, a number, and a special character.</small>
          <FieldError>{errors.password?.message}</FieldError>
        </label>
        <label className="field">
          <span>Confirm password</span>
          <input autoComplete="new-password" type="password" {...register("confirmPassword")} />
          <FieldError>{errors.confirmPassword?.message}</FieldError>
        </label>
        {formError && <p className="form-alert" role="alert">{formError}</p>}
        <button className="button button-primary button-full" disabled={activate.isPending} type="submit">
          {activate.isPending ? "Activating…" : "Activate account"}
        </button>
        <p className="form-footnote">Already activated? <Link to="/login">Sign in</Link></p>
      </form>
    </AuthLayout>
  );
}

function PasswordResetPage() {
  const [formError, setFormError] = useState("");
  const [completed, setCompleted] = useState(false);
  const { register, control, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(passwordResetSchema),
    defaultValues: { admissionNumber: "", resetCode: "", password: "", confirmPassword: "" },
  });
  const resetPassword = useMutation({
    mutationFn: ({ confirmPassword, ...body }) => apiRequest("/auth/reset-password", { method: "POST", body }),
    onSuccess: () => setCompleted(true),
    onError: (error) => setFormError(error.message),
  });

  return (
    <AuthLayout
      eyebrow="ACCOUNT RECOVERY"
      title="Set a new password."
      description="Ask your administrator for a one-time reset code, then create a new password."
    >
      {completed ? (
        <div className="form-card">
          <p className="success-message" role="status">Your password has been updated. You can now sign in.</p>
          <Link className="button button-primary button-full button-link" to="/login">Go to sign in</Link>
        </div>
      ) : (
        <form className="form-card" onSubmit={handleSubmit((values) => {
          setFormError("");
          resetPassword.mutate(values);
        })}>
          <label className="field">
            <span>DAVEX admission number</span>
            <AdmissionNumberField autoComplete="username" control={control} forceFormat name="admissionNumber" placeholder="DVL" />
            <FieldError>{errors.admissionNumber?.message}</FieldError>
          </label>
          <label className="field">
            <span>One-time reset code</span>
            <input autoComplete="one-time-code" {...register("resetCode")} />
            <FieldError>{errors.resetCode?.message}</FieldError>
          </label>
          <label className="field">
            <span>New password</span>
            <input autoComplete="new-password" type="password" {...register("password")} />
            <small>At least 4 characters, with uppercase and lowercase letters, a number, and a special character.</small>
            <FieldError>{errors.password?.message}</FieldError>
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input autoComplete="new-password" type="password" {...register("confirmPassword")} />
            <FieldError>{errors.confirmPassword?.message}</FieldError>
          </label>
          {formError && <p className="form-alert" role="alert">{formError}</p>}
          <button className="button button-primary button-full" disabled={resetPassword.isPending} type="submit">
            {resetPassword.isPending ? "Updating password…" : "Update password"}
          </button>
          <p className="form-footnote">Have your password? <Link to="/login">Sign in</Link></p>
        </form>
      )}
    </AuthLayout>
  );
}

function AuthFrame({
  children,
  user,
  onLogout,
  navigationItems,
  activeSection,
  onNavigate,
  pageTitle,
}) {
  const logout = useMutation({
    mutationFn: () => apiRequest("/auth/logout", { method: "POST", body: {} }),
    onSuccess: onLogout,
  });
  const isAdmin = user.role === "admin";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="sidebar-label">WORKSPACE</div>
        <nav aria-label="Main navigation" className="sidebar-nav">
          {navigationItems ? navigationItems.map(({ id, label, icon: Icon }) => (
            <button
              aria-current={activeSection === id ? "page" : undefined}
              className={`nav-item ${activeSection === id ? "nav-item-active" : ""}`}
              key={id}
              onClick={() => startTransition(() => onNavigate(id))}
              type="button"
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </button>
          )) : (
            <Link className="nav-item nav-item-active" to={isAdmin ? "/admin" : "/student"}>
              <LayoutDashboard size={18} aria-hidden="true" />
              <span>Dashboard</span>
            </Link>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="profile-chip">
            <span className="avatar">{user.fullName.slice(0, 1).toUpperCase()}</span>
            <span className="profile-details">
              <strong>{user.fullName}</strong>
              <small>{isAdmin ? "Admin / Instructor" : "Student"}</small>
            </span>
          </div>
          <button
            className="nav-item logout-button"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
            type="button"
          >
            <LogOut size={18} aria-hidden="true" />
            <span>{logout.isPending ? "Signing out…" : "Sign out"}</span>
          </button>
          {logout.isError && <p className="sidebar-error" role="alert">{logout.error.message}</p>}
        </div>
      </aside>
      <main className="workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">{isAdmin ? "ADMIN / INSTRUCTOR" : "STUDENT WORKSPACE"}</p>
            <h1>{isAdmin ? pageTitle ?? "Learning overview" : `Welcome, ${user.fullName.split(" ")[0]}`}</h1>
          </div>
          <span className="role-pill"><ShieldCheck size={15} aria-hidden="true" /> {isAdmin ? "Administrator" : "Student"}</span>
        </header>
        <WorkspaceErrorBoundary key={activeSection}>
          <Suspense fallback={<div className="empty-state">Loading workspace…</div>}>
            {children}
          </Suspense>
        </WorkspaceErrorBoundary>
      </main>
    </div>
  );
}

function StudentManagement() {
  const queryClient = useQueryClient();
  const {
    register: registerEdit,
    handleSubmit: handleEditSubmit,
    reset: resetEdit,
    formState: { errors: editErrors },
  } = useForm({
    resolver: zodResolver(studentSchema),
    defaultValues: { fullName: "", phone: "", email: "" },
  });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [issuedCode, setIssuedCode] = useState(null);
  const [editingStudent, setEditingStudent] = useState(null);
  const studentsQuery = useQuery({
    queryKey: ["admin", "students", { search, status, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: "25" });
      if (search.trim()) params.set("search", search.trim());
      if (status) params.set("status", status);
      return apiRequest(`/admin/students?${params}`);
    },
    placeholderData: (previousData) => previousData,
  });
  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(studentSchema),
    defaultValues: { fullName: "", phone: "", email: "" },
  });

  const createStudent = useMutation({
    mutationFn: (values) => apiRequest("/admin/students", {
      method: "POST",
      body: { ...values, email: values.email || undefined },
    }),
    onSuccess: async (data) => {
      setIssuedCode(data);
      reset();
      await queryClient.invalidateQueries({ queryKey: ["admin", "students"] });
    },
  });
  const changeStatus = useMutation({
    mutationFn: ({ id, nextStatus }) => apiRequest(`/admin/students/${id}/status`, {
      method: "PATCH",
      body: { status: nextStatus },
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "students"] }),
  });
  const issueActivationCode = useMutation({
    mutationFn: (id) => apiRequest(`/admin/students/${id}/activation-code`, { method: "POST", body: {} }),
    onSuccess: (data) => setIssuedCode({ kind: "activation", ...data }),
  });
  const issueResetCode = useMutation({
    mutationFn: (id) => apiRequest(`/admin/students/${id}/password-reset-code`, { method: "POST", body: {} }),
    onSuccess: (data) => setIssuedCode({ kind: "reset", ...data }),
  });
  const updateStudent = useMutation({
    mutationFn: ({ id, values }) => apiRequest(`/admin/students/${id}`, {
      method: "PATCH",
      body: { ...values, email: values.email || "" },
    }),
    onSuccess: async () => {
      setEditingStudent(null);
      resetEdit();
      await queryClient.invalidateQueries({ queryKey: ["admin", "students"] });
    },
  });
  const deleteStudent = useMutation({
    mutationFn: (id) => apiRequest(`/admin/students/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "students"] }),
  });
  const students = studentsQuery.data?.students ?? [];
  const pagination = studentsQuery.data?.pagination;
  const actionError = [
    changeStatus.error,
    issueActivationCode.error,
    issueResetCode.error,
    updateStudent.error,
    deleteStudent.error,
  ].find(Boolean);

  return (
    <section className="admin-content" id="students">
      <div className="section-heading">
        <div>
          <p className="eyebrow">LEARNER MANAGEMENT</p>
          <h2>Students</h2>
          <p>Register learners before they activate their accounts.</p>
        </div>
        <span className="count-chip">{pagination?.total ?? "—"} records</span>
      </div>

      <div className="content-grid">
        <section className="panel registration-panel">
          <div className="panel-heading">
            <span className="panel-icon"><UserPlus size={18} aria-hidden="true" /></span>
            <div><h3>Register a student</h3><p>Admission numbers are generated automatically.</p></div>
          </div>
          <form onSubmit={handleSubmit((values) => {
            createStudent.reset();
            setIssuedCode(null);
            createStudent.mutate(values);
          })}>
            <label className="field">
              <span>Full name</span>
              <input autoComplete="name" {...register("fullName")} />
              <FieldError>{errors.fullName?.message}</FieldError>
            </label>
            <label className="field">
              <span>Phone number</span>
              <input autoComplete="tel" type="tel" {...register("phone")} />
              <FieldError>{errors.phone?.message}</FieldError>
            </label>
            <label className="field">
              <span>Email <small>Optional</small></span>
              <input autoComplete="email" type="email" {...register("email")} />
              <FieldError>{errors.email?.message}</FieldError>
            </label>
            {createStudent.isError && <p className="form-alert" role="alert">{createStudent.error.message}</p>}
            <button className="button button-primary button-full" disabled={createStudent.isPending} type="submit">
              {createStudent.isPending ? "Registering…" : "Register student"}
            </button>
          </form>
          {issuedCode && (
            <div className="activation-result" role="status">
              <h4>{issuedCode.kind === "reset" ? "Password reset code issued" : "One-time code issued"}</h4>
              <p>Admission number: <strong>{issuedCode.student.admissionNumber}</strong></p>
              <p>
                Give this one-time {issuedCode.kind === "reset" ? "reset" : "activation"} code to the student securely.
                It is shown only here. If it is lost, issue a new code.
              </p>
              <code>{issuedCode.kind === "reset" ? issuedCode.resetCode : issuedCode.activationCode}</code>
              <button className="text-button" onClick={() => setIssuedCode(null)} type="button">Dismiss code</button>
            </div>
          )}
        </section>

        <section className="panel student-list-panel">
          {editingStudent && (
            <form className="student-edit-form" onSubmit={handleEditSubmit((values) => {
              updateStudent.reset();
              updateStudent.mutate({ id: editingStudent.id, values });
            })}>
              <div className="panel-heading">
                <span className="panel-icon"><Pencil size={17} aria-hidden="true" /></span>
                <div><h3>Edit student</h3><p>{editingStudent.admissionNumber}</p></div>
              </div>
              <label className="field">
                <span>Full name</span>
                <input autoComplete="name" {...registerEdit("fullName")} />
                <FieldError>{editErrors.fullName?.message}</FieldError>
              </label>
              <label className="field">
                <span>Phone number</span>
                <input autoComplete="tel" type="tel" {...registerEdit("phone")} />
                <FieldError>{editErrors.phone?.message}</FieldError>
              </label>
              <label className="field">
                <span>Email <small>Optional</small></span>
                <input autoComplete="email" type="email" {...registerEdit("email")} />
                <FieldError>{editErrors.email?.message}</FieldError>
              </label>
              {updateStudent.isError && <p className="form-alert" role="alert">{updateStudent.error.message}</p>}
              <div className="edit-actions">
                <button className="button button-primary" disabled={updateStudent.isPending} type="submit">
                  {updateStudent.isPending ? "Saving…" : "Save changes"}
                </button>
                <button className="button button-secondary" onClick={() => setEditingStudent(null)} type="button">Cancel</button>
              </div>
            </form>
          )}
          <div className="list-toolbar">
            <label className="search-field">
              <Search size={17} aria-hidden="true" />
              <input
                aria-label="Search students"
                onChange={(event) => {
                  setPage(1);
                  setSearch(event.target.value);
                }}
                placeholder="Search name or admission number"
                value={search}
              />
            </label>
            <label className="filter-field">
              <ArrowDownUp size={16} aria-hidden="true" />
              <select aria-label="Filter by account status" onChange={(event) => {
                setPage(1);
                setStatus(event.target.value);
              }} value={status}>
                <option value="">All statuses</option>
                <option value="pending_activation">Pending activation</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
          </div>

          {studentsQuery.isLoading ? (
            <div className="empty-state">Loading student records…</div>
          ) : studentsQuery.isError ? (
            <div className="empty-state error-state" role="alert">{studentsQuery.error.message}</div>
          ) : students.length === 0 ? (
            <div className="empty-state">
              <Users size={24} aria-hidden="true" />
              <strong>No students found</strong>
              <span>Try a different search or register a learner.</span>
            </div>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Student</th><th>Admission number</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {students.map((student) => (
                    <tr key={student.id}>
                      <td><strong>{student.fullName}</strong><small>{student.email || student.phone}</small></td>
                      <td className="admission-number">{student.admissionNumber}</td>
                      <td><span className={`status-tag status-${student.status}`}>{statusNames[student.status]}</span></td>
                      <td className="table-action">
                        <div className="student-actions">
                          <button
                            className="text-button"
                            onClick={() => {
                              setIssuedCode(null);
                              setEditingStudent(student);
                              resetEdit({
                                fullName: student.fullName,
                                phone: student.phone,
                                email: student.email || "",
                              });
                            }}
                            type="button"
                          >
                            Edit
                          </button>
                          {student.status === "pending_activation" && (
                            <button
                              className="text-button"
                              disabled={issueActivationCode.isPending}
                              onClick={() => {
                                issueActivationCode.reset();
                                issueActivationCode.mutate(student.id);
                              }}
                              type="button"
                            >
                              <RotateCcw size={12} aria-hidden="true" /> Reissue code
                            </button>
                          )}
                          {student.status === "active" && (
                            <button
                              className="text-button"
                              disabled={issueResetCode.isPending}
                              onClick={() => {
                                issueResetCode.reset();
                                issueResetCode.mutate(student.id);
                              }}
                              type="button"
                            >
                              <KeyRound size={12} aria-hidden="true" /> Reset password
                            </button>
                          )}
                          {student.status !== "pending_activation" && (
                            <button
                              className="text-button"
                              disabled={changeStatus.isPending}
                              onClick={() => changeStatus.mutate({
                                id: student.id,
                                nextStatus: student.status === "active" ? "suspended" : "active",
                              })}
                              type="button"
                            >
                              {student.status === "active" ? "Suspend" : "Reactivate"}
                            </button>
                          )}
                          <button
                            className="text-button text-button-danger"
                            disabled={deleteStudent.isPending}
                            onClick={() => {
                              if (window.confirm(`Remove ${student.fullName} from the active student list? Their admission number will remain reserved.`)) {
                                deleteStudent.reset();
                                deleteStudent.mutate(student.id);
                              }
                            }}
                            type="button"
                          >
                            <Trash2 size={12} aria-hidden="true" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {actionError && <p className="table-error" role="alert">{actionError.message}</p>}

          {pagination && pagination.pages > 1 && (
            <div className="pagination">
              <span>Page {pagination.page} of {pagination.pages}</span>
              <div>
                <button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} type="button"><ChevronLeft size={17} /></button>
                <button aria-label="Next page" disabled={page >= pagination.pages} onClick={() => setPage((value) => value + 1)} type="button"><ChevronRight size={17} /></button>
              </div>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

function AdminCourseCard({
  course,
  activeStudents,
  onUpdateCourse,
  onDeleteCourse,
  onAddModule,
  onUploadMaterial,
  onEnrollStudent,
  onRemoveStudent,
}) {
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [formError, setFormError] = useState("");
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(course.title);
  const [editDescription, setEditDescription] = useState(course.description);

  async function saveCourse(event) {
    event.preventDefault();
    setFormError("");
    try {
      await onUpdateCourse(course, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        status: course.status,
      });
      setEditing(false);
    } catch (error) {
      setFormError(error.message);
    }
  }

  async function changeCourseStatus() {
    setFormError("");
    try {
      await onUpdateCourse(course, {
        title: course.title,
        description: course.description,
        status: course.status === "published" ? "draft" : "published",
      });
    } catch (error) {
      setFormError(error.message);
    }
  }

  function submitModule(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    onAddModule(course.id, {
      title: String(values.get("title") ?? ""),
      description: String(values.get("description") ?? ""),
    });
    form.reset();
  }

  function submitMaterial(event, moduleId) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const title = String(values.get("title") ?? "");
    const file = values.get("file");
    if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".pdf") || file.size >= 10 * 1024 * 1024) {
      setFormError("Choose a PDF file smaller than 10 MB.");
      return;
    }
    setFormError("");
    onUploadMaterial(course.id, moduleId, title, file);
    form.reset();
  }

  return (
    <article className="panel course-panel">
      <header className="course-card-heading">
        <div>
          <span className={`status-tag status-${course.status}`}>{course.status === "published" ? "Published" : "Draft"}</span>
          {!editing ? (
            <>
              <h3>{course.title}</h3>
              <p>{course.description || "No course description added."}</p>
            </>
          ) : (
            <form className="course-edit-form" onSubmit={saveCourse}>
              <label className="field">
                <span>Course name</span>
                <input
                  maxLength="120"
                  minLength="2"
                  onChange={(event) => setEditTitle(event.target.value)}
                  required
                  value={editTitle}
                />
              </label>
              <label className="field">
                <span>Description <small>Optional</small></span>
                <textarea
                  maxLength="2000"
                  onChange={(event) => setEditDescription(event.target.value)}
                  rows="2"
                  value={editDescription}
                />
              </label>
              {formError && <p className="form-alert" role="alert">{formError}</p>}
              <div className="course-header-actions">
                <button className="button button-primary" type="submit">Save changes</button>
                <button className="button button-secondary" onClick={() => {
                  setEditTitle(course.title);
                  setEditDescription(course.description);
                  setEditing(false);
                  setFormError("");
                }} type="button">Cancel</button>
              </div>
            </form>
          )}
        </div>
        {!editing && (
          <div className="course-header-actions">
            <button className="button button-secondary" onClick={() => setEditing(true)} type="button">
              <Pencil size={14} /> Edit
            </button>
            <button
              className="button button-secondary"
              disabled={course.modules.length === 0 && course.status === "draft"}
              onClick={() => { void changeCourseStatus(); }}
              type="button"
            >
              {course.status === "published" ? "Unpublish" : "Publish"}
            </button>
            <button className="text-button text-button-danger" onClick={() => {
              if (window.confirm(
                `Delete "${course.title}"? Courses with enrollments, projects, schedules, or Q&A cannot be deleted to preserve learning history.`,
              )) onDeleteCourse(course.id);
            }} type="button"><Trash2 size={14} /> Delete</button>
          </div>
        )}
      </header>

      <div className="course-modules">
        <h4>Modules <span>{course.modules.length}</span></h4>
        {course.modules.length === 0 ? (
          <p className="course-empty">Add the first module to this course.</p>
        ) : course.modules.map((module, index) => (
          <details className="module-item" key={module.id}>
            <summary>
              <span>{index + 1}. {module.title}</span>
              <small>{module.materials.length} PDF materials</small>
            </summary>
            {module.description && <p className="module-description">{module.description}</p>}
            <ul className="material-list">
              {module.materials.map((material) => (
                <li key={material.id}>
                  <FileText size={15} aria-hidden="true" />
                  <span>{material.title}</span>
                  <small>{(material.size / (1024 * 1024)).toFixed(2)} MB</small>
                </li>
              ))}
              {module.materials.length === 0 && <li className="course-empty">No materials uploaded.</li>}
            </ul>
            <form className="material-upload-form" onSubmit={(event) => submitMaterial(event, module.id)}>
              <label className="field">
                <span>Material title</span>
                <input maxLength="120" minLength="2" name="title" required />
              </label>
              <label className="field">
                <span>PDF file <small>Under 10 MB</small></span>
                <input accept="application/pdf,.pdf" name="file" required type="file" />
              </label>
              {formError && <p className="form-alert" role="alert">{formError}</p>}
              <button className="button button-secondary" type="submit"><Upload size={15} /> Upload PDF</button>
            </form>
          </details>
        ))}
      </div>

      <form className="module-create-form" onSubmit={submitModule}>
        <h4>Add module</h4>
        <label className="field">
          <span>Module title</span>
          <input maxLength="120" minLength="2" name="title" placeholder="e.g. Using GIMP" required />
        </label>
        <label className="field">
          <span>Description <small>Optional</small></span>
          <textarea maxLength="1000" name="description" rows="2" />
        </label>
        <button className="button button-primary" type="submit"><Plus size={15} /> Add module</button>
      </form>

      <div className="course-enrollment">
        <h4>Assigned students <span>{course.students.length}</span></h4>
        <form className="enrollment-form" onSubmit={(event) => {
          event.preventDefault();
          if (!selectedStudentId) return;
          onEnrollStudent(course.id, selectedStudentId);
          setSelectedStudentId("");
        }}>
          <label className="sr-only" htmlFor={`student-${course.id}`}>Assign a student</label>
          <select
            id={`student-${course.id}`}
            onChange={(event) => setSelectedStudentId(event.target.value)}
            value={selectedStudentId}
          >
            <option value="">Select an active student</option>
            {activeStudents.map((student) => (
              <option key={student.id} value={student.id}>{student.admissionNumber} · {student.fullName}</option>
            ))}
          </select>
          <button className="button button-secondary" disabled={!selectedStudentId} type="submit">Assign</button>
        </form>
        {course.students.length > 0 && (
          <ul className="enrolled-students">
            {course.students.map((student) => (
              <li key={student.id}>
                <span><strong>{student.fullName}</strong><small>{student.admissionNumber}</small></span>
                <button className="text-button text-button-danger" onClick={() => onRemoveStudent(course.id, student.id)} type="button">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

    </article>
  );
}

function CourseManagement() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const coursesQuery = useQuery({
    queryKey: ["admin", "courses", page],
    queryFn: () => apiRequest(`/admin/courses?page=${page}&limit=25`),
    placeholderData: (previousData) => previousData,
  });
  const studentsQuery = useQuery({
    queryKey: ["admin", "active-students"],
    queryFn: () => apiRequest("/admin/students?status=active&limit=100"),
  });
  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(courseFormSchema),
    defaultValues: { title: "", description: "" },
  });

  const refreshCourses = () => queryClient.invalidateQueries({ queryKey: ["admin", "courses"] });
  const createCourse = useMutation({
    mutationFn: (values) => apiRequest("/admin/courses", { method: "POST", body: values }),
    onSuccess: async () => {
      reset();
      await refreshCourses();
    },
  });
  const updateCourse = useMutation({
    mutationFn: ({ courseId, values }) => apiRequest(`/admin/courses/${courseId}`, {
      method: "PATCH",
      body: values,
    }),
    onSuccess: refreshCourses,
  });
  const deleteCourse = useMutation({
    mutationFn: (courseId) => apiRequest(`/admin/courses/${courseId}`, { method: "DELETE" }),
    onSuccess: refreshCourses,
  });
  const addModule = useMutation({
    mutationFn: ({ courseId, values }) => apiRequest(`/admin/courses/${courseId}/modules`, {
      method: "POST",
      body: values,
    }),
    onSuccess: refreshCourses,
  });
  const uploadMaterial = useMutation({
    mutationFn: ({ courseId, moduleId, title, file }) => apiRequest(
      `/admin/courses/${courseId}/modules/${moduleId}/materials?title=${encodeURIComponent(title)}`,
      { method: "POST", rawBody: file, headers: { "Content-Type": "application/pdf" } },
    ),
    onSuccess: refreshCourses,
  });
  const enrollStudent = useMutation({
    mutationFn: ({ courseId, studentId }) => apiRequest(`/admin/courses/${courseId}/enrollments`, {
      method: "PUT",
      body: { studentId },
    }),
    onSuccess: refreshCourses,
  });
  const removeStudent = useMutation({
    mutationFn: ({ courseId, studentId }) => apiRequest(`/admin/courses/${courseId}/enrollments/${studentId}`, {
      method: "DELETE",
    }),
    onSuccess: refreshCourses,
  });
  const courses = coursesQuery.data?.courses ?? [];
  const pagination = coursesQuery.data?.pagination;
  const errorsToShow = [
    createCourse.error,
    updateCourse.error,
    deleteCourse.error,
    addModule.error,
    uploadMaterial.error,
    enrollStudent.error,
    removeStudent.error,
    studentsQuery.error,
  ].filter(Boolean);

  return (
    <section className="admin-content" id="courses">
      <div className="section-heading">
        <div>
          <p className="eyebrow">LEARNING CONTENT</p>
          <h2>Courses and modules</h2>
          <p>Create courses, organize modules, add protected PDFs, and assign students.</p>
        </div>
        <span className="count-chip">{pagination?.total ?? "—"} courses</span>
      </div>

      <form className="panel course-create-form" onSubmit={handleSubmit((values) => {
        createCourse.reset();
        createCourse.mutate(values);
      })}>
        <div className="panel-heading">
          <span className="panel-icon"><Plus size={18} aria-hidden="true" /></span>
          <div><h3>Create a course</h3><p>New courses start as drafts and are only visible to assigned students after publishing.</p></div>
        </div>
        <div className="course-create-fields">
          <label className="field">
            <span>Course name</span>
            <input maxLength="120" {...register("title")} placeholder="e.g. Graphic Design" />
            <FieldError>{errors.title?.message}</FieldError>
          </label>
          <label className="field">
            <span>Description <small>Optional</small></span>
            <textarea maxLength="2000" rows="2" {...register("description")} />
            <FieldError>{errors.description?.message}</FieldError>
          </label>
          <button className="button button-primary" disabled={createCourse.isPending} type="submit">
            {createCourse.isPending ? "Creating…" : "Create draft"}
          </button>
        </div>
        {createCourse.isError && <p className="form-alert" role="alert">{createCourse.error.message}</p>}
      </form>

      {errorsToShow.map((error, index) => (
        <p className="form-alert course-alert" key={`${error.code}-${index}`} role="alert">{error.message}</p>
      ))}
      {studentsQuery.data?.students.length === 0 && (
        <p className="empty-state">Register and activate students before assigning them to courses.</p>
      )}
      {coursesQuery.isLoading ? (
        <div className="empty-state">Loading courses…</div>
      ) : coursesQuery.isError ? (
        <div className="empty-state error-state" role="alert">{coursesQuery.error.message}</div>
      ) : courses.length === 0 ? (
        <div className="empty-state"><BookOpen size={24} /><strong>No courses yet</strong><span>Create your first course above.</span></div>
      ) : (
        <div className="course-list">
          {courses.map((course) => (
            <AdminCourseCard
              activeStudents={studentsQuery.data?.students ?? []}
              course={course}
              key={course.id}
              onAddModule={(courseId, values) => addModule.mutate({ courseId, values })}
              onDeleteCourse={(courseId) => deleteCourse.mutate(courseId)}
              onEnrollStudent={(courseId, studentId) => enrollStudent.mutate({ courseId, studentId })}
              onRemoveStudent={(courseId, studentId) => removeStudent.mutate({ courseId, studentId })}
              onUpdateCourse={(currentCourse, values) => updateCourse.mutateAsync({
                courseId: currentCourse.id,
                values,
              })}
              onUploadMaterial={(courseId, moduleId, title, file) => uploadMaterial.mutate({
                courseId,
                moduleId,
                title,
                file,
              })}
            />
          ))}
        </div>
      )}

      {pagination && pagination.pages > 1 && (
        <div className="pagination course-pagination">
          <span>Page {pagination.page} of {pagination.pages}</span>
          <div>
            <button aria-label="Previous course page" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} type="button"><ChevronLeft size={17} /></button>
            <button aria-label="Next course page" disabled={page >= pagination.pages} onClick={() => setPage((value) => value + 1)} type="button"><ChevronRight size={17} /></button>
          </div>
        </div>
      )}
    </section>
  );
}

function AdminDashboard({ user, onLogout }) {
  const [activeSection, setActiveSection] = useState("students");
  const navigationItems = [
    { id: "students", label: "Students", icon: Users },
    { id: "courses", label: "Courses", icon: BookOpen },
    { id: "assignments", label: "Projects", icon: ClipboardCheck },
    { id: "schedule", label: "Schedules", icon: CalendarDays },
    { id: "questions", label: "Q&A", icon: MessageCircle },
  ];
  const activeLabel = navigationItems.find((item) => item.id === activeSection)?.label ?? "Dashboard";

  return (
    <AuthFrame
      activeSection={activeSection}
      navigationItems={navigationItems}
      onLogout={onLogout}
      onNavigate={setActiveSection}
      pageTitle={activeLabel}
      user={user}
    >
      {activeSection === "students" && <StudentManagement />}
      {activeSection === "courses" && <CourseManagement />}
      {activeSection === "assignments" && <AdminAssignmentManagement />}
      {activeSection === "schedule" && <AdminScheduleManagement />}
      {activeSection === "questions" && <CourseQuestions role="admin" />}
    </AuthFrame>
  );
}

function StudentCourseCard({ course }) {
  const [viewingMaterial, setViewingMaterial] = useState(null);
  const viewMaterial = useMutation({
    mutationFn: ({ moduleId, material }) => apiRequest(
      `/student/courses/${course.id}/modules/${moduleId}/materials/${material.id}/view`,
      { responseType: "blob" },
    ),
    onSuccess: (blob, { material }) => setViewingMaterial({
      title: material.title,
      url: URL.createObjectURL(blob),
    }),
  });

  useEffect(() => () => {
    if (viewingMaterial?.url) URL.revokeObjectURL(viewingMaterial.url);
  }, [viewingMaterial]);

  return (
    <article className="panel student-course-card">
      <div className="course-card-heading">
        <div>
          <span className="status-tag status-published">Enrolled course</span>
          <h3>{course.title}</h3>
          <p>{course.description || "Your instructor has not added a description yet."}</p>
        </div>
        <BookOpenCheck size={22} aria-hidden="true" />
      </div>
      <div className="course-modules">
        <h4>Learning modules <span>{course.modules.length}</span></h4>
        {course.modules.map((module, index) => (
          <details className="module-item" key={module.id}>
            <summary><span>{index + 1}. {module.title}</span><small>{module.materials.length} materials</small></summary>
            {module.description && <p className="module-description">{module.description}</p>}
            <ul className="material-list student-material-list">
              {module.materials.map((material) => (
                <li key={material.id}>
                  <FileText size={15} aria-hidden="true" />
                  <span>{material.title}</span>
                  <button
                    className="text-button"
                    disabled={viewMaterial.isPending}
                    onClick={() => viewMaterial.mutate({ moduleId: module.id, material })}
                    type="button"
                  >
                    {viewMaterial.isPending ? "Opening…" : "View PDF"}
                  </button>
                </li>
              ))}
              {module.materials.length === 0 && <li className="course-empty">No materials are available in this module yet.</li>}
            </ul>
          </details>
        ))}
      </div>
      {viewMaterial.isError && <p className="form-alert" role="alert">{viewMaterial.error.message}</p>}
      {viewingMaterial && (
        <section className="pdf-preview" aria-label="PDF material viewer">
          <div className="pdf-preview-heading">
            <strong>{viewingMaterial.title}</strong>
            <button className="text-button" onClick={() => setViewingMaterial(null)} type="button">Close viewer</button>
          </div>
          <iframe title={viewingMaterial.title} src={viewingMaterial.url} />
        </section>
      )}
    </article>
  );
}

function StudentDashboard({ user, onLogout }) {
  const [activeSection, setActiveSection] = useState("courses");
  const coursesQuery = useQuery({
    queryKey: ["student", "courses"],
    queryFn: () => apiRequest("/student/courses"),
  });
  const courses = coursesQuery.data?.courses ?? [];
  const navigationItems = [
    { id: "courses", label: "My courses", icon: BookOpenCheck },
    { id: "assignments", label: "Projects", icon: ClipboardCheck },
    { id: "schedule", label: "Schedule", icon: CalendarDays },
    { id: "questions", label: "Q&A", icon: MessageCircle },
  ];
  const activeLabel = navigationItems.find((item) => item.id === activeSection)?.label ?? "Learning";

  return (
    <AuthFrame
      activeSection={activeSection}
      navigationItems={navigationItems}
      onLogout={onLogout}
      onNavigate={setActiveSection}
      pageTitle={activeLabel}
      user={user}
    >
      {activeSection === "courses" && <section className="student-learning">
        <div className="section-heading">
          <div>
            <p className="eyebrow">YOUR LEARNING JOURNEY</p>
            <h2>My courses</h2>
            <p>View the courses and PDF materials assigned to you by your instructor.</p>
          </div>
          <span className="count-chip">{courses.length} courses</span>
        </div>
        {coursesQuery.isLoading ? (
          <div className="empty-state">Loading your courses…</div>
        ) : coursesQuery.isError ? (
          <div className="empty-state error-state" role="alert">{coursesQuery.error.message}</div>
        ) : courses.length === 0 ? (
          <section className="student-welcome">
            <div className="welcome-icon"><BookOpenCheck size={22} aria-hidden="true" /></div>
            <h2>No courses assigned yet</h2>
            <p>Your instructor’s published courses will appear here once you are enrolled.</p>
          </section>
        ) : (
          <div className="course-list">
            {courses.map((course) => <StudentCourseCard course={course} key={course.id} />)}
          </div>
        )}
      </section>}
      {activeSection === "assignments" && <StudentAssignments />}
      {activeSection === "schedule" && <StudentSchedule />}
      {activeSection === "questions" && <CourseQuestions role="student" />}
    </AuthFrame>
  );
}

export default function App() {
  const queryClient = useQueryClient();
  const authQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => apiRequest("/auth/me"),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const user = authQuery.data?.user;
  const handleLogin = (authenticatedUser) => {
    queryClient.setQueryData(["auth", "me"], { user: authenticatedUser });
  };
  const handleLogout = () => {
    queryClient.setQueryData(["auth", "me"], { user: null });
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
  };

  if (authQuery.isLoading) {
    return <LoadingPage />;
  }

  return (
    <Routes>
      <Route
        path="/"
        element={<Navigate replace to={user ? routeForUser(user) : "/login"} />}
      />
      <Route
        path="/login"
        element={user ? <Navigate replace to={routeForUser(user)} /> : <LoginPage onLogin={handleLogin} />}
      />
      <Route
        path="/activate"
        element={user ? <Navigate replace to={routeForUser(user)} /> : <ActivationPage onLogin={handleLogin} />}
      />
      <Route
        path="/reset-password"
        element={user ? <Navigate replace to={routeForUser(user)} /> : <PasswordResetPage />}
      />
      <Route
        path="/admin"
        element={user?.role === "admin"
          ? <AdminDashboard user={user} onLogout={handleLogout} />
          : <Navigate replace to={user ? "/student" : "/login"} />}
      />
      <Route
        path="/student"
        element={user?.role === "student"
          ? <StudentDashboard user={user} onLogout={handleLogout} />
          : <Navigate replace to={user ? "/admin" : "/login"} />}
      />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  );
}
