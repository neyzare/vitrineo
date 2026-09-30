-- Valeur d'enum à part : PostgreSQL ne permet pas de l'utiliser dans la transaction qui la crée.
ALTER TYPE "DomainStatus" ADD VALUE 'REGISTERING' BEFORE 'PENDING_VERIFICATION';
