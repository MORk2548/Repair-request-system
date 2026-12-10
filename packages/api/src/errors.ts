export class VersionConflictError extends Error {
  name = 'VersionConflictError';
}
export class ForbiddenTransitionError extends Error {
  name = 'ForbiddenTransitionError';
}
export class ForbiddenEditError extends Error {
  name = 'ForbiddenEditError';
}
export class InvalidCategoryError extends Error {
  name = 'InvalidCategoryError';
}
export class AssigneeRequiredError extends Error {
  name = 'AssigneeRequiredError';
}
export class ResolutionRequiredError extends Error {
  name = 'ResolutionRequiredError';
}
export class ReasonRequiredError extends Error {
  name = 'ReasonRequiredError';
}
export class PhotoLimitError extends Error {
  name = 'PhotoLimitError';
}
export class PhotoInvalidError extends Error {
  name = 'PhotoInvalidError';
  constructor(readonly reason: 'mime' | 'size') {
    super(`photo_invalid_${reason}`);
  }
}

export class ForbiddenError extends Error {
  name = 'ForbiddenError';
}
export class NotFoundError extends Error {
  name = 'NotFoundError';
}
export class InvalidRangeError extends Error {
  name = 'InvalidRangeError';
}
export class BranchInUseError extends Error {
  name = 'BranchInUseError';
}
export class DuplicateNameError extends Error {
  name = 'DuplicateNameError';
}
export class ForbiddenScheduleError extends Error {
  name = 'ForbiddenScheduleError';
}
export class InvalidDateError extends Error {
  name = 'InvalidDateError';
}
export class InvalidCostError extends Error {
  name = 'InvalidCostError';
}
export class ReporterInactiveError extends Error {
  name = 'ReporterInactiveError';
}
export class WrongPasswordError extends Error {
  name = 'WrongPasswordError';
}
export type InspectionErrorReason = 'invalid_due_date' | 'too_early' | 'incomplete_results' | 'already_recorded' | 'plan_inactive';
export class InspectionError extends Error {
  name = 'InspectionError';
  constructor(
    readonly reason: InspectionErrorReason,
    options?: ErrorOptions,
  ) {
    super(reason, options);
  }
}
export class CheckTypeInUseError extends Error {
  name = 'CheckTypeInUseError';
}
export class DuplicatePlanError extends Error {
  name = 'DuplicatePlanError';
}
export class DuplicateSerialError extends Error {
  name = 'DuplicateSerialError';
}
export class EquipmentInUseError extends Error {
  name = 'EquipmentInUseError';
}
export class UsernameTakenError extends Error {
  name = 'UsernameTakenError';
}
export class DuplicateAssetTagError extends Error {
  name = 'DuplicateAssetTagError';
}
// a refusal from the admin-users Edge Function; message is the Thai text it returned
export class AdminError extends Error {
  name = 'AdminError';
  constructor(
    message: string,
    readonly status: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

// keys are the exception messages raised in supabase/migrations
const DB_ERRORS = {
  version_conflict: VersionConflictError,
  forbidden_transition: ForbiddenTransitionError,
  forbidden_edit: ForbiddenEditError,
  forbidden_schedule: ForbiddenScheduleError,
  invalid_date: InvalidDateError,
  invalid_category: InvalidCategoryError,
  assignee_required: AssigneeRequiredError,
  resolution_required: ResolutionRequiredError,
  reason_required: ReasonRequiredError,
  photo_limit: PhotoLimitError,
  forbidden: ForbiddenError,
  invalid_range: InvalidRangeError,
  not_found: NotFoundError,
  branch_in_use: BranchInUseError,
  reporter_inactive: ReporterInactiveError,
  invalid_cost: InvalidCostError,
  equipment_in_use: EquipmentInUseError,
  username_taken: UsernameTakenError,
} as const;

export function throwDbError(error: { message: string }): never {
  if (Object.hasOwn(DB_ERRORS, error.message)) {
    throw new DB_ERRORS[error.message as keyof typeof DB_ERRORS](error.message, { cause: error });
  }
  throw error instanceof Error ? error : new Error(error.message, { cause: error });
}
