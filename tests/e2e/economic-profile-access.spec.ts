import { test, expect } from '@playwright/test';
test('economic profile reads authenticate before parsing guessed scopes and remain private',async({request})=>{
 const r=await request.get('/api/v1/economic-profile?shareId=guessed');expect(r.status()).toBe(401);expect(await r.json()).toMatchObject({error:'UNAUTHENTICATED'});expect(r.headers()['cache-control']).toContain('no-store');
 for(const url of ['/profiles','/profiles/guessed','/profiles/shared/guessed']){const page=await request.get(url,{maxRedirects:0});expect(page.status()).toBe(307);expect(page.headers().location).toBe('/sign-in?reason=session-required');expect(page.headers()['cache-control']).toContain('no-store');}
});
test('profile writes require same origin and current authentication',async({request})=>{
 expect((await request.post('/api/v1/economic-profile',{headers:{Origin:'https://foreign.example'},data:{}})).status()).toBe(403);
 expect((await request.post('/api/v1/economic-profile',{headers:{Origin:'http://127.0.0.1:3101'},data:{}})).status()).toBe(401);
});
