import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { GuestOnly, RequireGuardian, RequireSession } from './auth/guards';
import { Children } from './pages/Children';
import { Home } from './pages/Home';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Profiles } from './pages/Profiles';
import { Register } from './pages/Register';

/** The front page: the product for visitors, the learner's home once signed in. */
function FrontPage() {
  const { session } = useAuth();
  return session ? <Home /> : <Landing />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route index element={<FrontPage />} />
          <Route element={<GuestOnly />}>
            <Route path="register" element={<Register />} />
            <Route path="login" element={<Login />} />
          </Route>
          <Route element={<RequireSession />}>
            <Route path="profiles" element={<Profiles />} />
            <Route element={<RequireGuardian />}>
              <Route path="children" element={<Children />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
