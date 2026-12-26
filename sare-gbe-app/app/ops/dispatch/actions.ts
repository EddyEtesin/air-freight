"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase";

type AuthorisedSession = { db: Awaited<ReturnType<typeof supabaseServer>> | null; error: string | null };

async function authorised(): Promise<AuthorisedSession> {
  const db=await supabaseServer();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return {db:null,error:"Your session has expired."};
  const {data:profile}=await db.from("profiles").select("role").eq("id",user.id).single();
  if(!profile||!["ops_agent","admin"].includes(profile.role)) {
    return {db:null,error:"You do not have permission to manage dispatch."};
  }
  return {db,error:null};
}

export async function createFlight(input:unknown){
  const parsed=z.object({
    flight_number:z.string().trim().min(2),carrier_id:z.string().uuid(),
    origin_iata:z.string().length(3),destination_iata:z.string().length(3),
    departure_at:z.string().min(1),ground_handler:z.string().trim().min(2),
    payload_capacity_kg:z.number().positive(),
  }).safeParse(input);
  if(!parsed.success)return {error:"Complete all flight details with a valid payload capacity."};
  const {db,error}=await authorised();
  if(error||!db)return {error:error??"Authorisation failed."};
  if(parsed.data.origin_iata===parsed.data.destination_iata)return {error:"Flight origin and destination must differ."};
  const {data,error:rpcError}=await db.rpc("create_flight_manifest",{
    p_flight_number:parsed.data.flight_number,p_carrier_id:parsed.data.carrier_id,
    p_origin_iata:parsed.data.origin_iata,p_destination_iata:parsed.data.destination_iata,
    p_departure_at:parsed.data.departure_at,p_ground_handler:parsed.data.ground_handler,
    p_payload_capacity_kg:parsed.data.payload_capacity_kg,
  });
  if(rpcError)return {error:rpcError.message};
  revalidatePath("/ops/dispatch");revalidatePath("/ops");
  return {success:true,manifestId:String(data)};
}

export async function assignAwb(manifestId:string,shipmentId:string){
  const parsed=z.object({manifestId:z.string().uuid(),shipmentId:z.string().uuid()}).safeParse({manifestId,shipmentId});
  if(!parsed.success)return {error:"Select a valid flight and AWB."};
  const {db,error}=await authorised();
  if(error||!db)return {error:error??"Authorisation failed."};
  const {error:rpcError}=await db.rpc("assign_shipment_to_manifest",{p_manifest_id:manifestId,p_shipment_id:shipmentId});
  if(rpcError)return {error:rpcError.message};
  revalidatePath("/ops/dispatch");revalidatePath("/ops/verification");
  return {success:true};
}

export async function dispatchFlight(manifestId:string){
  if(!z.string().uuid().safeParse(manifestId).success)return {error:"Invalid flight manifest."};
  const {db,error}=await authorised();
  if(error||!db)return {error:error??"Authorisation failed."};
  const {data,error:rpcError}=await db.rpc("dispatch_flight",{p_manifest_id:manifestId});
  if(rpcError)return {error:rpcError.message};
  revalidatePath("/ops/dispatch");revalidatePath("/ops");
  return {success:true,count:Number(data)};
}


export async function recordFlightArrival(manifestId:string,actualArrivalAt:string,arrivalNote=""){
  const parsed=z.object({
    manifestId:z.string().uuid(),
    actualArrivalAt:z.string().datetime({offset:true}),
    arrivalNote:z.string().trim().max(1000),
  }).safeParse({manifestId,actualArrivalAt,arrivalNote});
  if(!parsed.success)return {error:"Enter a valid flight manifest and actual arrival time."};
  const {db,error}=await authorised();
  if(error||!db)return {error:error??"Authorisation failed."};
  const {data,error:rpcError}=await db.rpc("arrive_flight",{
    p_manifest_id:parsed.data.manifestId,
    p_actual_arrival_at:parsed.data.actualArrivalAt,
    p_arrival_note:parsed.data.arrivalNote||null,
  });
  if(rpcError)return {error:rpcError.message};
  revalidatePath("/ops/dispatch");
  revalidatePath("/ops/shipments");
  revalidatePath("/ops/verification");
  revalidatePath("/ops");
  revalidatePath("/dashboard");
  return {success:true,count:Number(data)};
}
