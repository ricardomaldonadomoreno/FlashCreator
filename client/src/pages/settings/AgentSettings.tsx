import AgentProviders from "@/components/AgentProviders";
import { useSettings } from "./settings-context";

export default function AgentSettings() {
  const { locked } = useSettings();
  return <AgentProviders locked={locked} />;
}
