// Route builders. Always use these — exercise ids contain ':' and must be encoded.
export const paths = {
  home: () => '/',
  workout: (id: string) => `/workout/${encodeURIComponent(id)}`,
  history: () => '/history',
  progress: () => '/progress',
  bodyweight: () => '/progress/bodyweight',
  routines: () => '/routines',
  routine: (id: string) => `/routines/${encodeURIComponent(id)}`,
  exercises: () => '/exercises',
  exercise: (id: string) => `/exercises/${encodeURIComponent(id)}`,
  settings: () => '/settings',
  friends: () => '/friends',
  friend: (userId: string) => `/friends/${encodeURIComponent(userId)}`,
  friendWorkout: (userId: string, workoutId: string) =>
    `/friends/${encodeURIComponent(userId)}/workouts/${encodeURIComponent(workoutId)}`,
}
