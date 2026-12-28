import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { GuestOnly, RequireGuardian, RequireSession } from './auth/guards';
import { Children } from './pages/Children';
import { ClassroomPage } from './pages/ClassroomPage';
import { Classrooms } from './pages/Classrooms';
import { ExamPage } from './pages/ExamPage';
import { EditExam, NewExam } from './pages/ExamForm';
import { ExamProgressPage } from './pages/ExamProgress';
import { Home } from './pages/Home';
import { Join } from './pages/Join';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { NewClassroom } from './pages/NewClassroom';
import { PracticePage } from './pages/Practice';
import { Profiles } from './pages/Profiles';
import { Register } from './pages/Register';
import { AppShell } from './shell/AppShell';

// Teacher-only, opened now and then.
const MaterialProgressPage = lazy(() =>
  import('./pages/MaterialProgress').then((module) => ({ default: module.MaterialProgressPage })),
);

// Importing is visited now and then, so its screen loads only when opened.
const ImportCards = lazy(() =>
  import('./pages/ImportCards').then((module) => ({ default: module.ImportCards })),
);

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
          <Route element={<GuestOnly />}>
            <Route path="register" element={<Register />} />
            <Route path="login" element={<Login />} />
          </Route>
          <Route element={<RequireSession />}>
            {/* "Who's studying?" comes before any profile's screens, so it has no shell. */}
            <Route path="profiles" element={<Profiles />} />
          </Route>
          <Route element={<AppShell />}>
            <Route index element={<FrontPage />} />
            <Route element={<RequireSession />}>
              <Route path="exams/new" element={<NewExam />} />
              <Route path="exams/:examId" element={<ExamPage />} />
              <Route path="exams/:examId/edit" element={<EditExam />} />
              <Route path="exams/:examId/practice" element={<PracticePage />} />
              <Route path="exams/:examId/progress" element={<ExamProgressPage />} />
              <Route
                path="exams/:examId/import"
                element={
                  <Suspense fallback={null}>
                    <ImportCards />
                  </Suspense>
                }
              />
              <Route path="classrooms" element={<Classrooms />} />
              <Route path="classrooms/:id" element={<ClassroomPage />} />
              <Route path="join" element={<Join />} />
              <Route element={<RequireGuardian />}>
                <Route path="children" element={<Children />} />
                <Route path="classrooms/new" element={<NewClassroom />} />
                <Route
                  path="classrooms/:id/materials/:assignmentId"
                  element={
                    <Suspense fallback={null}>
                      <MaterialProgressPage />
                    </Suspense>
                  }
                />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
