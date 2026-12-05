import type React from "react";
import useAuth from "../../hooks/useAuth";
import { useAppStore } from "../../store/appStore";
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Alert, Card, Button, Input, Typography } from "antd";
import { getApiErrorMessage } from "../../utils/apiErrors";

import "./login_page.css";

const { Text, Paragraph } = Typography;

export function DemoAuthControls() {
  const { isAuthenticated, user, login, logout } = useAuth();
  const [usernameVal, setUsernameVal] = useState("");
  const [passwordVal, setPasswordVal] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);

  const handleLogin = async () => {
    setLoginError(null);
    try {
      await login(usernameVal, passwordVal);
    } catch (e) {
      // e.g. "Incorrect username or password" or "This account has been disabled."
      setLoginError(getApiErrorMessage(e, "Sign-in failed."));
    }
  };

  return (
    <Card
      title="OpenAegis Security System"
      style={{ width: "400px", margin: "0 auto", marginTop: "50px" }}
    >
      <div style={{ marginTop: 12 }}>
        {isAuthenticated ? (
          <>
            <Text>Signed in as: {user?.username}</Text>
            <Button onClick={() => logout()}>Sign out</Button>
          </>
        ) : (
          <div>
            <Paragraph>Enter your credentials to sign in.</Paragraph>
            {loginError && (
              <Alert type="error" title={loginError} showIcon style={{ marginBottom: 12 }} />
            )}
            <div className="input-field">
              <Text>
                <label htmlFor="username">Username</label>
              </Text>
              <Input
                id="username"
                value={usernameVal}
                onChange={(e) => setUsernameVal(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>
            <div className="input-field" style={{ marginTop: "1em" }}>
              <Text>
                <label htmlFor="password">Password</label>
              </Text>
              <Input.Password
                id="password"
                value={passwordVal}
                onChange={(e) => setPasswordVal(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>
            <Button
              style={{ marginTop: "1em" }}
              type="primary"
              onClick={handleLogin}
            >
              Sign in
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

const LoginPage = (): React.ReactElement => {
  const { isAuthenticated } = useAuth();
  const needsAdmin = useAppStore((s) => s.setupStatus?.needs_admin);
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated) {
      navigate("/home", { replace: true });
    }
  }, [isAuthenticated, navigate]);

  // Nobody to sign in as yet — create the first admin instead.
  if (needsAdmin) {
    return <Navigate to="/setup" replace />;
  }

  return (
    <div className="signin-screen-container">
      <DemoAuthControls />
    </div>
  );
};

export default LoginPage;
