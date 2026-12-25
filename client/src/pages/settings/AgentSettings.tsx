import AgentProviders from "@/components/AgentProviders";
import PublicChatSettings from "@/components/PublicChatSettings";
import { useSettings } from "./settings-context";

export default function AgentSettings() {
  const { locked } = useSettings();
  return <><AgentProviders locked={locked} /><PublicChatSettings locked={locked} /></>;
}
