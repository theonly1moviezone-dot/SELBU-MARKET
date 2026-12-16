import { NextResponse } from "next/server";
const NO_STORE={"Cache-Control":"no-store, max-age=0"};
export async function POST(request:Request){
 const url=new URL(request.url); const origin=request.headers.get("origin");
 if(origin&&origin!==url.origin) return NextResponse.json({error:"Ombi si sahihi."},{status:403,headers:NO_STORE});
 let body:unknown; try{body=await request.json();}catch{return NextResponse.json({error:"Invitation haipatikani."},{status:400,headers:NO_STORE});}
 const token=body&&typeof body==="object"&&!Array.isArray(body)?(body as Record<string,unknown>).token:null;
 if(typeof token!=="string"||!/^[0-9a-f]{64}$/.test(token)) return NextResponse.json({error:"Invitation haipatikani."},{status:400,headers:NO_STORE});
 const response=NextResponse.json({success:true},{headers:NO_STORE});
 response.cookies.set("selbu_delivery_invitation",token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/api/delivery/invitations/accept",maxAge:604800});
 return response;
}
