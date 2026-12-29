import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import Home from "@/pages/Home";
import SettingsLayout from "@/pages/settings/SettingsLayout";
import WhatsappSettings from "@/pages/settings/WhatsappSettings";
import AgentSettings from "@/pages/settings/AgentSettings";
import KnowledgeSettings from "@/pages/settings/KnowledgeSettings";
import FreeModelInstructions from "@/pages/settings/FreeModelInstructions";
import Landing from "@/pages/Landing";
import AuthPage from "@/pages/AuthPage";
import AgentTest from "@/pages/AgentTest";
import PublicChat from "@/pages/PublicChat";
import WebChatPage from "@/pages/WebChatPage";
import Flows from "@/pages/Flows";
import { Redirect, Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import AuthGate from "./components/AuthGate";
import { ThemeProvider } from "./contexts/ThemeContext";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Landing} />
      <Route path="/login"><AuthPage mode="login" /></Route>
      <Route path="/registro"><AuthPage mode="signup" /></Route>
      <Route path="/bandeja"><AuthGate><Home /></AuthGate></Route>
      <Route path="/flujos"><AuthGate><Flows /></AuthGate></Route>
      <Route path="/ajustes/whatsapp"><AuthGate><SettingsLayout><WhatsappSettings /></SettingsLayout></AuthGate></Route>
      <Route path="/ajustes/agente"><AuthGate><SettingsLayout><AgentSettings /></SettingsLayout></AuthGate></Route>
      <Route path="/ajustes/conocimiento"><AuthGate><SettingsLayout><KnowledgeSettings /></SettingsLayout></AuthGate></Route>
      <Route path="/ajustes/conocimiento/modelos-free"><AuthGate><SettingsLayout><FreeModelInstructions /></SettingsLayout></AuthGate></Route>
      <Route path="/ajustes"><Redirect to="/ajustes/whatsapp" /></Route>
      <Route path="/prueba-agente"><AuthGate><AgentTest /></AuthGate></Route>
      <Route path="/probaragente"><AuthGate><AgentTest /></AuthGate></Route>
      <Route path="/probar-agente"><AuthGate><AgentTest /></AuthGate></Route>
      <Route path="/chat-web"><AuthGate><WebChatPage /></AuthGate></Route>
      <Route path="/chat/:slug" component={PublicChat} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
