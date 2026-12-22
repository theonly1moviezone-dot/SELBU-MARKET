import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
function sameOrigin(request: Request) { const origin=request.headers.get("origin"); return !origin || origin===new URL(request.url).origin; }
async function client() { const supabase=await createSupabaseServerClient(); const {data,error}=await supabase.auth.getUser(); return {supabase,user:error?null:data.user}; }
export async function GET(request: Request) {
 if(!sameOrigin(request)) return NextResponse.json({error:"Ombi si sahihi."},{status:403,headers:NO_STORE});
 const id=new URL(request.url).searchParams.get("orderItemId");
 if(!id||!UUID.test(id)) return NextResponse.json({error:"Oda haijatambuliwa."},{status:400,headers:NO_STORE});
 const {supabase,user}=await client(); if(!user) return NextResponse.json({error:"Ingia kwanza."},{status:401,headers:NO_STORE});
 const {data,error}=await supabase.rpc("seller_get_delivery_assignment_v1",{p_order_item_id:id});
 if(error) return NextResponse.json({error:"Imeshindikana kupata taarifa za assignment."},{status:403,headers:NO_STORE});
 return NextResponse.json({success:true,data},{headers:NO_STORE});
}
export async function POST(request: Request) {
 if(!sameOrigin(request)) return NextResponse.json({error:"Ombi si sahihi."},{status:403,headers:NO_STORE});
 const {supabase,user}=await client(); if(!user) return NextResponse.json({error:"Ingia kwanza."},{status:401,headers:NO_STORE});
 let body:unknown; try{body=await request.json();}catch{return NextResponse.json({error:"Ombi si sahihi."},{status:400,headers:NO_STORE});}
 if(!body||typeof body!=="object"||Array.isArray(body)) return NextResponse.json({error:"Ombi si sahihi."},{status:400,headers:NO_STORE});
 const p=body as Record<string,unknown>; if(typeof p.orderItemId!=="string"||!UUID.test(p.orderItemId)) return NextResponse.json({error:"Oda haijatambuliwa."},{status:400,headers:NO_STORE});
 const minutes=typeof p.expiresInMinutes==="number"?p.expiresInMinutes:1440; const instructions=typeof p.instructions==="string"?p.instructions.trim():null;
 if(!Number.isInteger(minutes)||minutes<15||minutes>10080||(instructions&&instructions.length>1000)) return NextResponse.json({error:"Muda au maelekezo si sahihi."},{status:400,headers:NO_STORE});
 const {data,error}=await supabase.rpc("seller_create_delivery_assignment_invitation_v1",{p_order_item_id:p.orderItemId,p_expires_in_minutes:minutes,p_instructions:instructions});
 if(error||data?.success!==true||typeof data.invitation_token!=="string") return NextResponse.json({error:"Imeshindikana kutengeneza invitation. Hakiki oda na idhini ya seller."},{status:400,headers:NO_STORE});
 return NextResponse.json({success:true,assignmentId:data.assignment_id,invitationToken:data.invitation_token,expiresAt:data.expires_at},{headers:NO_STORE});
}
export async function DELETE(request: Request) {
 if(!sameOrigin(request)) return NextResponse.json({error:"Ombi si sahihi."},{status:403,headers:NO_STORE});
 const {supabase,user}=await client(); if(!user) return NextResponse.json({error:"Ingia kwanza."},{status:401,headers:NO_STORE});
 let body:unknown; try{body=await request.json();}catch{return NextResponse.json({error:"Ombi si sahihi."},{status:400,headers:NO_STORE});}
 const id=body&&typeof body==="object"&&!Array.isArray(body)?(body as Record<string,unknown>).assignmentId:null;
 if(typeof id!=="string"||!UUID.test(id)) return NextResponse.json({error:"Assignment haijatambuliwa."},{status:400,headers:NO_STORE});
 const {data,error}=await supabase.rpc("seller_revoke_delivery_assignment_v1",{p_assignment_id:id});
 if(error||data?.success!==true) return NextResponse.json({error:"Imeshindikana kufuta delivery access."},{status:403,headers:NO_STORE});
 return NextResponse.json({success:true},{headers:NO_STORE});
}
