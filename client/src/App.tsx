import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import Home from "@/pages/Home";
import Settings from "@/pages/Settings";
import Landing from "@/pages/Landing";
import AuthPage from "@/pages/AuthPage";
import AgentTest from "@/pages/AgentTest";
import { Route, Switch } from "wouter";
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
      <Route path="/ajustes"><AuthGate><Settings /></AuthGate></Route>
      <Route path="/prueba-agente"><AuthGate><AgentTest /></AuthGate></Route>
      <Route path="/probaragente"><AuthGate><AgentTest /></AuthGate></Route>
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
