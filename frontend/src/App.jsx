import { useState } from 'react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import StudioLayout from './components/StudioLayout.jsx';
import Dashboard from './components/Dashboard.jsx';
import LazyRoute from './components/LazyRoute.jsx';
import SplashScreen from './components/SplashScreen.jsx';

export const loadBlogLibrary = () => import('./components/BlogLibrary.jsx');
export const loadBlogEditorPage = () => import('./components/BlogEditorPage.jsx');
export const loadThoughtPage = () => import('./components/ThoughtPage.jsx');
export const loadSettingsPage = () => import('./components/SettingsPage.jsx');
export const loadResearchWorkspacePage = () => import('./components/ResearchWorkspacePage.jsx');

export const nonEditorRouteLoaders = [
  loadBlogLibrary,
  loadThoughtPage,
  loadSettingsPage,
];

export const appRoutes = [
  {
    path: '/',
    element: <StudioLayout />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'research', element: <LazyRoute key="research" load={loadResearchWorkspacePage} /> },
      { path: 'research/:id', element: <LazyRoute key="research" load={loadResearchWorkspacePage} /> },
      { path: 'blogs', element: <LazyRoute key="blogs" load={loadBlogLibrary} /> },
      { path: 'blogs/:id', element: <LazyRoute key="blog-editor" load={loadBlogEditorPage} /> },
      { path: 'thoughts', element: <LazyRoute key="thoughts" load={loadThoughtPage} /> },
      { path: 'settings', element: <LazyRoute key="settings" load={loadSettingsPage} /> },
    ],
  },
];

const router = createBrowserRouter(appRoutes);

export default function App() {
  const [splashDone, setSplashDone] = useState(false);

  return (
    <>
      <div inert={!splashDone ? true : undefined}>
        <RouterProvider router={router} />
      </div>
      {!splashDone && <SplashScreen onComplete={() => setSplashDone(true)} />}
    </>
  );
}
