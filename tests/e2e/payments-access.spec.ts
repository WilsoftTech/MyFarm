import {test,expect} from '@playwright/test';
test('payment reads authenticate before parsing a guessed scope',async({request})=>{
 const r=await request.get('/api/v1/payments?farmId=guessed');expect(r.status()).toBe(401);expect(await r.json()).toMatchObject({error:'UNAUTHENTICATED'});expect(r.headers()['cache-control']).toContain('no-store');
 const page=await request.get('/payments',{maxRedirects:0});expect(page.status()).toBe(307);expect(page.headers().location).toBe('/sign-in?reason=session-required');expect(page.headers()['cache-control']).toContain('no-store');
});
test('payment writes require same origin and current authentication',async({request})=>{
 expect((await request.post('/api/v1/payments',{headers:{Origin:'https://foreign.example'},data:{}})).status()).toBe(403);
 expect((await request.post('/api/v1/payments',{headers:{Origin:'http://127.0.0.1:3101'},data:{}})).status()).toBe(401);
});
