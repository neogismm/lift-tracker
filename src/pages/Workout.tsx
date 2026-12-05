import { useParams } from 'react-router'
import { WorkoutScreen } from '../features/workout/WorkoutScreen'

export default function Workout() {
  const { id = '' } = useParams()
  // Keyed so switching workouts resets all local editing state.
  return <WorkoutScreen key={id} id={id} />
}
