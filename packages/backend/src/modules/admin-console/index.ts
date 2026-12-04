export {
  AdminConsoleService,
  type AdminConsoleServiceDeps,
} from "./application/AdminConsoleService";
export type {
  AdminConsoleActor,
  AdminConsoleRepository,
} from "./ports/AdminConsoleRepository";
export { InMemoryAdminConsoleRepository } from "./infra/InMemoryAdminConsoleRepository";
export { PostgresAdminConsoleRepository } from "./infra/PostgresAdminConsoleRepository";
