import type { RegistryAuthorization } from "@/modules/farmer-registry/application/registry";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { marketCommandSchema, marketIdSchema, marketScopeSchema, marketSectionSchema, type MarketRepository } from "../contracts/market";
function parse<T>(schema:{parse(value:unknown):T}, value:unknown):T {try{return schema.parse(value);}catch{throw new FoundationError("INVALID_INPUT");}}
export class MarketService {
 constructor(private readonly auth:RegistryAuthorization,private readonly repository:MarketRepository){}
 async command(input:unknown){const actor=await this.auth.account();return this.repository.command(actor.id,parse(marketCommandSchema,input));}
 async read(scope:unknown,section:unknown="offers",cursor:unknown=null){const actor=await this.auth.account();return this.repository.read(actor.id,parse(marketScopeSchema,scope),parse(marketSectionSchema,section),cursor===null?null:parse(marketIdSchema,cursor));}
}
