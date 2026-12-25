import StaffWorkspaceShell from "@/components/StaffWorkspaceShell";
import OpsRealtimeSync from "@/components/OpsRealtimeSync";
import { supabaseServer } from "@/lib/supabase";

export default async function OperationsLayout({children}:{children:React.ReactNode}){
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  const {data:profile}=user?await db.from("profiles").select("role").eq("id",user.id).single():{data:null};
  const role=profile?.role??"ops_agent";
  return <StaffWorkspaceShell role={role}><OpsRealtimeSync/>{children}</StaffWorkspaceShell>;
}
