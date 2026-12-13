import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { Layout } from './components/Layout'
import ExerciseDetail from './pages/ExerciseDetail'
import Bodyweight from './pages/Bodyweight'
import Exercises from './pages/Exercises'
import FriendProfile from './pages/FriendProfile'
import Friends from './pages/Friends'
import FriendWorkout from './pages/FriendWorkout'
import History from './pages/History'
import Home from './pages/Home'
import Progress from './pages/Progress'
import RoutineEdit from './pages/RoutineEdit'
import Routines from './pages/Routines'
import Settings from './pages/Settings'
import Workout from './pages/Workout'

const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'workout/:id', element: <Workout /> },
      { path: 'history', element: <History /> },
      { path: 'progress', element: <Progress /> },
      { path: 'progress/bodyweight', element: <Bodyweight /> },
      { path: 'routines', element: <Routines /> },
      { path: 'routines/:id', element: <RoutineEdit /> },
      { path: 'exercises', element: <Exercises /> },
      { path: 'exercises/:id', element: <ExerciseDetail /> },
      { path: 'settings', element: <Settings /> },
      { path: 'friends', element: <Friends /> },
      { path: 'friends/:userId', element: <FriendProfile /> },
      { path: 'friends/:userId/workouts/:workoutId', element: <FriendWorkout /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
