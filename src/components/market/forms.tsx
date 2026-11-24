import type { Field } from "@/components/cooperatives/command-form";
import { CommandForm } from "@/components/cooperatives/command-form";
export const quantityFields:Field[]=[{name:"quantity",label:"Quantity"},{name:"unit",label:"Quantity unit",initial:"KG",options:[{value:"KG",label:"kg"},{value:"TONNE",label:"tonnes"}]}];
export const commercialFields:Field[]=[{name:"product",label:"Product"},{name:"grade",label:"Grade (exact label)"},{name:"district",label:"District (exact name)"},...quantityFields];
export const priceFields:Field[]=[{name:"unitPrice",label:"Agreed price per kg"},{name:"currency",label:"Currency",initial:"UGX"}];
export function MarketForm({actorId,title,fixed,fields=[],notice}:{actorId:string;title:string;fixed:Record<string,string|number|boolean|null>;fields?:Field[];notice?:string}){
 return <CommandForm actorId={actorId} title={title} endpoint="/api/v1/market" fixed={fixed} fields={fields} notice={notice}/>;
}
