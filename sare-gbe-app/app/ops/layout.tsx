import StaffWorkspaceShell from "@/components/StaffWorkspaceShell";
import OpsRealtimeSync from "@/components/OpsRealtimeSync";

export default function OperationsLayout({ children }: { children: React.ReactNode }) {
  return <StaffWorkspaceShell><OpsRealtimeSync />{children}</StaffWorkspaceShell>;
}
