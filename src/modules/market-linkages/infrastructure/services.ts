import "server-only";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { database } from "@/modules/engineering-foundation/infrastructure/database";
import { MarketService } from "../application/market";
import { marketRepository } from "./repository";
export function marketService(){
 return new MarketService(authorizationService(),{
  command:(actor,cmd)=>marketRepository(database()).command(actor,cmd),
  read:(actor,scope,section,cursor)=>marketRepository(database()).read(actor,scope,section,cursor),
 });
}
