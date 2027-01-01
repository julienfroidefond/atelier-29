/**
 * Erreurs métier partagées entre l'API REST, le serveur MCP et les pages.
 * Chaque erreur porte un code HTTP et, si besoin, la liste des points à corriger.
 */
export class AppError extends Error {
  readonly status: number;
  readonly issues: string[];

  constructor(message: string, status = 400, issues: string[] = []) {
    super(message);
    this.name = new.target.name;
    this.status = status;
    this.issues = issues;
  }
}

export class PatternValidationError extends AppError {
  constructor(issues: string[], message = "Le modèle contient des erreurs de validation.") {
    super(message, 400, limitIssues(issues));
    this.name = "PatternValidationError";
  }
}

export class PatternNotFoundError extends AppError {
  constructor(slug: string) {
    super(`Aucun modèle ne correspond à « ${slug} ».`, 404);
    this.name = "PatternNotFoundError";
  }
}

export class PayloadError extends AppError {
  constructor(message = "Le corps de la requête doit être un objet JSON valide.") {
    super(message, 400);
    this.name = "PayloadError";
  }
}

/** Erreur de lecture ou de conversion d'une image côté MCP. */
export class ImageProcessingError extends AppError {
  constructor(message: string, issues: string[] = []) {
    super(message, 400, issues);
    this.name = "ImageProcessingError";
  }
}

/** Garde les messages d'erreur lisibles quand une grille entière est fautive. */
export function limitIssues(issues: string[], max = 12): string[] {
  if (issues.length <= max) return issues;
  return [...issues.slice(0, max), `… et ${issues.length - max} autre(s) erreur(s).`];
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
