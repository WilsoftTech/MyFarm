import {describe,it,expect} from 'vitest';
import {paymentCommandSchema,paymentScopeSchema} from '@/modules/payments-wallet/contracts/payment';
const command={requestId:crypto.randomUUID(),confirmed:true,scenario:'SUCCESS',type:'PAYOUT',walletId:crypto.randomUUID(),amount:'20000'};
describe('public simulation commands',()=>{
 it.each(['actorId','userId','tenantId','organizationId','balance','status','verification','providerReference'])('refuses client authority field %s',key=>expect(paymentCommandSchema.safeParse({...command,[key]:'forged'}).success).toBe(false));
 it.each(['0','-1','1e3','1,000','0.00001','10000000000000000',0.5,Number.MAX_SAFE_INTEGER+1])('refuses invalid exact amount %s',amount=>expect(paymentCommandSchema.safeParse({...command,amount}).success).toBe(false));
 it('requires confirmation and a known synthetic scenario',()=>{
  for(const change of [{confirmed:false},{confirmed:undefined},{scenario:'REAL_PROVIDER'},{requestId:'guess'},{walletId:'guess'}])expect(paymentCommandSchema.safeParse({...command,...change}).success).toBe(false);
 });
 it('canonicalizes exact safe amounts and identities for repeatable request hashes',()=>{
  const canonical=paymentCommandSchema.parse({...command,requestId:command.requestId.toUpperCase(),amount:'020000.0000'});expect(canonical).toEqual(command);
 });
 it('requires exactly one validated scope',()=>{
  expect(paymentScopeSchema.safeParse({farmId:crypto.randomUUID(),organizationId:crypto.randomUUID()}).success).toBe(false);
  expect(paymentScopeSchema.safeParse({farmId:crypto.randomUUID(),actorId:crypto.randomUUID()}).success).toBe(false);
 });
});
