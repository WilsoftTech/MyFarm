import {test,expect} from "@playwright/test";
test("market reads require authentication before guessed scope validation",async({request})=>{
 const response=await request.get("/api/v1/market?organizationId=guessed&section=orders");expect(response.status()).toBe(401);expect(await response.json()).toMatchObject({error:"UNAUTHENTICATED"});
});
test("market mutations require authentication and same origin",async({request})=>{
 const foreign=await request.post("/api/v1/market",{headers:{Origin:"https://foreign.example"},data:{}});expect(foreign.status()).toBe(403);
 const response=await request.post("/api/v1/market",{headers:{Origin:"http://127.0.0.1:3101"},data:{}});expect(response.status()).toBe(401);
});
