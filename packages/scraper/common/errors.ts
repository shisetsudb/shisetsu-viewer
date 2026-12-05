export class MaintenanceWindowError extends Error {
  override readonly name = "MaintenanceWindowError";
}

export class TargetNotFoundError extends Error {
  override readonly name = "TargetNotFoundError";
}

export class ScrapeStructureError extends Error {
  override readonly name = "ScrapeStructureError";
}
