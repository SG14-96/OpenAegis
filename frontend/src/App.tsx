import "./App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { StartRedirect } from "./components/StartRedirect";
import { SetupGate } from "./components/SetupGate";
import ProtectedRoute from "./components/ProtectedRoute";
import SetupRoute from "./components/SetupRoute";
import LoginPage from "./pages/login_page/login_page";
import AppWrapper from "./components/AppWrapper";
import HomePage from "./pages/home/home_page";
import NotificationsPage from "./pages/notifications_page/notifications_page";
import { SettingsPage } from "./pages/settings/settings_page";
import { SetupWorkflowContainer } from "./pages/setup_workflow/SetupWorkflowContainer";

function App() {
  return (
    <BrowserRouter>
      <SetupGate>
        <Routes>
          <Route path="/" element={<StartRedirect />} />
          <Route path="/signin" element={<LoginPage />} />
          <Route
            path="/setup"
            element={
              <SetupRoute>
                <SetupWorkflowContainer />
              </SetupRoute>
            }
          />
          <Route
            path="/home"
            element={
              <ProtectedRoute>
                <AppWrapper>
                  <HomePage />
                </AppWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <AppWrapper>
                  <NotificationsPage />
                </AppWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <AppWrapper>
                  <SettingsPage />
                </AppWrapper>
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<StartRedirect />} />
        </Routes>
      </SetupGate>
    </BrowserRouter>
  );
}

export default App;
