import { marketService } from "@/modules/market-linkages/infrastructure/services";
import { commandBody, failureResponse, privateHeaders } from "@/modules/engineering-foundation/infrastructure/http";
export async function POST(request:Request){
 try{return Response.json(await marketService().command(await commandBody(request)),{headers:privateHeaders});}
 catch(error){return failureResponse(error,crypto.randomUUID());}
}
export async function GET(request:Request){
 try{const q=new URL(request.url).searchParams;const scope=q.has("farmId")?{farmId:q.get("farmId")}:{organizationId:q.get("organizationId")};return Response.json(await marketService().read(scope,q.get("section")??"offers",q.get("cursor")),{headers:privateHeaders});}
 catch(error){return failureResponse(error,crypto.randomUUID());}
}
