import "server-only";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { database } from "@/modules/engineering-foundation/infrastructure/database";
import { PartnerService } from "../application/partners";
import { partnerRepository } from "./repository";
import { syntheticPartner } from "./simulation";
export function partnerService() {
  return new PartnerService(authorizationService(), {
    command: (actor, command) => partnerRepository(database()).command(actor, command),
    prepareDispatch: (actor, id) => partnerRepository(database()).prepareDispatch(actor, id),
    applyReply: (actor, sent, reply) => partnerRepository(database()).applyReply(actor, sent, reply),
    read: (actor, query) => partnerRepository(database()).read(actor, query),
  }, syntheticPartner);
}
