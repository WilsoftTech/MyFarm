import "server-only";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { database } from "@/modules/engineering-foundation/infrastructure/database";
import { EconomicProfileService } from "../application/profile";
import { economicProfileRepository } from "./repository";
export function economicProfileService() {
  return new EconomicProfileService(authorizationService(), {
    command: (actor, cmd) => economicProfileRepository(database()).command(actor, cmd),
    read: (actor, query) => economicProfileRepository(database()).read(actor, query),
  });
}
