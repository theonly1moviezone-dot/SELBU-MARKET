import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase-server";
const NO_STORE={"Cache-Control":"no-store, max-age=0"};
export async function POST(request:Request){
 const url=new URL(request.url); const origin=request.headers.get("origin");
 if(origin&&origin!==url.origin) return NextResponse.json({error:"Ombi si sahihi."},{status:403,headers:NO_STORE});
 const supabase=await createSupabaseServerClient(); const {data:auth,error:authError}=await supabase.auth.getUser();
 const store=await cookies(); const token=store.get("selbu_delivery_invitation")?.value;
 const clear=(response:NextResponse)=>{response.cookies.set("selbu_delivery_invitation","",{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/api/delivery/invitations/accept",maxAge:0});return response;};
 if(authError||!auth.user) return NextResponse.json({error:"Ingia kwanza ili kukubali kazi ya delivery."},{status:401,headers:NO_STORE});
 if(!token) return NextResponse.json({error:"Invitation haipatikani au muda wake umeisha."},{status:400,headers:NO_STORE});
 const {data,error}=await supabase.rpc("delivery_accept_assignment_invitation_v2",{p_invitation_token:token});
 if(error||data?.success!==true) return clear(NextResponse.json({error:"Invitation haipatikani au muda wake umeisha."},{status:400,headers:NO_STORE}));
 return clear(NextResponse.json({success:true},{headers:NO_STORE}));
}
