import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
const NO_STORE={"Cache-Control":"no-store, max-age=0"};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function GET(){
 const supabase=await createSupabaseServerClient(); const {data:auth,error:authError}=await supabase.auth.getUser();
 if(authError||!auth.user) return NextResponse.json({error:"Ingia kwanza."},{status:401,headers:NO_STORE});
 const {data,error}=await supabase.rpc("delivery_list_my_assignments_v1");
 if(error) return NextResponse.json({error:"Imeshindikana kupata kazi za delivery."},{status:403,headers:NO_STORE});
 return NextResponse.json({success:true,tasks:data??[]},{headers:NO_STORE});
}
export async function POST(request:Request){
 const origin=request.headers.get("origin"); if(origin&&origin!==new URL(request.url).origin) return NextResponse.json({error:"Ombi si sahihi."},{status:403,headers:NO_STORE});
 const supabase=await createSupabaseServerClient(); const {data:auth,error:authError}=await supabase.auth.getUser();
 if(authError||!auth.user) return NextResponse.json({error:"Ingia kwanza."},{status:401,headers:NO_STORE});
 let body:unknown; try{body=await request.json();}catch{return NextResponse.json({error:"Ombi si sahihi."},{status:400,headers:NO_STORE});}
 const id=body&&typeof body==="object"&&!Array.isArray(body)?(body as Record<string,unknown>).assignmentId:null;
 if(typeof id!=="string"||!UUID.test(id)) return NextResponse.json({error:"Kazi haijatambuliwa."},{status:400,headers:NO_STORE});
 const {data,error}=await supabase.rpc("delivery_report_handover_v1",{p_assignment_id:id});
 if(error||data?.success!==true) return NextResponse.json({error:"Huwezi kuripoti handover ya kazi hii."},{status:403,headers:NO_STORE});
 return NextResponse.json({success:true,data},{headers:NO_STORE});
}
