import { supabaseServer } from "@/lib/supabase";
import AuditLogsManager from "./audit-manager";

export const dynamic="force-dynamic";

export default async function AuditPage(){
  const db=await supabaseServer();
  const {data,error}=await db.from("audit_logs")
    .select("id,actor_id,action,entity_id,metadata,table_name,record_id,old_data,new_data,actor_email,terminal_tag,terminal_ip,created_at")
    .order("created_at",{ascending:false}).limit(250);
  return <AuditLogsManager logs={(data??[]) as never[]} loadError={error?.message}/>;
}
