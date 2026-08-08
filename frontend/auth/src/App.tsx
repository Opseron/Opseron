/**
 * Auth Frontend – Login, Register, Tenant Setup.
 *
 * TODO:
 * - Implement login form → POST /api/auth/login
 *   { email, password, tenantSlug } → { accessToken, refreshToken, user }
 *   Store access token in memory (NOT localStorage), refresh token in httpOnly cookie
 * - Implement register form → POST /api/auth/register
 *   { firstName, lastName, email, password, tenantSlug }
 * - Implement "Create Organization" form → POST /api/auth/tenants
 *   { name, slug, plan }
 * - Implement forgot password → POST /api/auth/forgot-password { email }
 * - Implement reset password → POST /api/auth/reset-password { token, newPassword }
 * - Implement token refresh on app load → POST /api/auth/refresh
 * - On successful login → redirect to shell app
 * - Add social login buttons (Google, Microsoft) if needed — requires oauth endpoints
 * - Add "Remember me" → longer refresh token TTL
 * - Show error messages from API (invalid credentials, account locked, etc.)
 */

import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";

const Login         = React.lazy(() => import("./pages/Login"));
const Register      = React.lazy(() => import("./pages/Register"));
const ForgotPass    = React.lazy(() => import("./pages/ForgotPassword"));
const ResetPass     = React.lazy(() => import("./pages/ResetPassword"));
const CreateTenant  = React.lazy(() => import("./pages/CreateTenant"));
const AcceptInvite  = React.lazy(() => import("./pages/AcceptInvite"));

export default function App() {
  return (
    <React.Suspense fallback={<div style={{ display: "flex", justifyContent: "center", padding: "4rem" }}><div className="op-spinner op-spinner--md" /></div>}>
      <Routes>
        <Route path="/"                element={<Navigate to="/login" replace />} />
        <Route path="/login"           element={<Login />} />
        <Route path="/register"        element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPass />} />
        <Route path="/reset-password"  element={<ResetPass />} />
        <Route path="/create-tenant"   element={<CreateTenant />} />
        <Route path="/accept-invite"   element={<AcceptInvite />} />
      </Routes>
    </React.Suspense>
  );
}
