export function getMongoConnectionOptions() {
  return process.platform === "win32" ? { family: 4 } : {};
}
