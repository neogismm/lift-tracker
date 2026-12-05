#!/usr/bin/env node
// Builds the built-in exercise library from free-exercise-db (public domain, The Unlicense):
//   https://github.com/yuhonas/free-exercise-db
//
//   node scripts/build-library.mjs                 # download the dataset and regenerate
//   node scripts/build-library.mjs --input file    # use a local copy of dist/exercises.json
//
// Writes:
//   src/data/library/exercises.json     core fields only, one compact row per exercise (bundled with the app)
//   src/data/library/instructions.json  { [id]: string[] } — lazy-loaded by getExerciseInstructions()
//
// Images are not stored: every source exercise has images at <IMAGE_BASE><source id>/<n>.jpg, so the
// JSON only keeps the image count and src/data/library/index.ts expands it into absolute URLs.
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SOURCE_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'src/data/library')

/** Ids used by the original seed / demo data. They must keep resolving. */
const SEED_IDS = [
  'Barbell_Bench_Press_-_Medium_Grip', 'Barbell_Squat', 'Barbell_Deadlift', 'Romanian_Deadlift',
  'Standing_Military_Press', 'Bent_Over_Barbell_Row', 'Barbell_Curl', 'Barbell_Hip_Thrust', 'Dumbbell_Bench_Press',
  'Incline_Dumbbell_Press', 'Dumbbell_Shoulder_Press', 'Side_Lateral_Raise', 'Dumbbell_Bicep_Curl', 'Hammer_Curls',
  'One-Arm_Dumbbell_Row', 'Dumbbell_Lunges', 'Goblet_Squat', 'Triceps_Pushdown', 'Lying_Triceps_Press',
  'Wide-Grip_Lat_Pulldown', 'Seated_Cable_Rows', 'Face_Pull', 'Cable_Crossover', 'Leg_Press', 'Leg_Extensions',
  'Lying_Leg_Curls', 'Standing_Calf_Raises', 'Pullups', 'Chin-Up', 'Dips_-_Triceps_Version', 'Pushups',
  'Hanging_Leg_Raise', 'Plank', 'Running_Treadmill', 'Rowing_Stationary',
]

const KINDS = ['weight_reps', 'bodyweight_reps', 'duration', 'distance']
const EQUIPMENT = ['barbell', 'dumbbell', 'kettlebell', 'machine', 'cable', 'bodyweight', 'band', 'other']
const MUSCLES = [
  'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'glutes', 'hamstrings', 'lats',
  'lower back', 'middle back', 'neck', 'quadriceps', 'shoulders', 'traps', 'triceps',
]

const EQUIPMENT_MAP = {
  barbell: 'barbell',
  'e-z curl bar': 'barbell',
  dumbbell: 'dumbbell',
  kettlebells: 'kettlebell',
  machine: 'machine',
  cable: 'cable',
  'body only': 'bodyweight',
  bands: 'band',
  'medicine ball': 'other',
  'exercise ball': 'other',
  other: 'other',
}

// ---------------------------------------------------------------------------------------------
// Curated overrides, keyed by the ORIGINAL dataset name (the script fails if a key goes missing).
// name: replaces the generated name (the original name is then kept as an alias so it stays searchable).
// ---------------------------------------------------------------------------------------------
const OVERRIDES = {
  // Chest
  'Barbell Bench Press - Medium Grip': { name: 'Bench Press (Barbell)', aliases: ['bench', 'flat bench', 'bp', 'barbell bench'] },
  'Barbell Incline Bench Press - Medium Grip': { aliases: ['incline bench'] },
  'Decline Barbell Bench Press': { aliases: ['decline bench'] },
  'Close-Grip Barbell Bench Press': { aliases: ['cgbp', 'close grip bench'] },
  'Dumbbell Bench Press': { aliases: ['db bench', 'dumbbell press', 'flat db press'] },
  'Incline Dumbbell Press': { name: 'Incline Bench Press (Dumbbell)', aliases: ['incline db press'] },
  'Incline Dumbbell Bench With Palms Facing In': { name: 'Incline Bench Press - Palms In (Dumbbell)' },
  'Bodyweight Flyes': { kind: 'bodyweight_reps', equipment: 'bodyweight' },
  'Machine Bench Press': { name: 'Chest Press (Machine)', aliases: ['machine chest press', 'seated chest press'] },
  'Leverage Chest Press': { aliases: ['hammer strength chest press', 'plate loaded chest press'] },
  Butterfly: { name: 'Pec Deck (Machine)', aliases: ['machine fly', 'chest fly machine', 'pec fly'] },
  'Reverse Machine Flyes': { name: 'Reverse Pec Deck (Machine)', aliases: ['rear delt fly machine', 'reverse fly machine'] },
  'Cable Crossover': { aliases: ['cable fly', 'cable flye'] },
  'Dumbbell Flyes': { name: 'Chest Fly (Dumbbell)', aliases: ['db fly', 'dumbbell fly'] },
  Pushups: { name: 'Push-Up', aliases: ['pushup', 'press-up'] },
  'Push-Ups - Close Triceps Position': { name: 'Diamond Push-Up', aliases: ['close triceps push-up', 'triangle push-up'] },
  'Dips - Triceps Version': { name: 'Triceps Dip', aliases: ['dip', 'bar dip'] },
  'Dips - Chest Version': { name: 'Chest Dip', aliases: ['dip'] },
  'Parallel Bar Dip': { aliases: ['dip'] },
  'Dip Machine': { name: 'Seated Dip (Machine)', kind: 'weight_reps', aliases: ['dip machine', 'triceps dip machine'] },

  // Legs
  'Barbell Squat': { name: 'Squat (Barbell)', aliases: ['back squat', 'bb squat', 'high bar squat'] },
  'Barbell Full Squat': { name: 'Full Squat (Barbell)', aliases: ['atg squat', 'deep squat'] },
  'Front Barbell Squat': { aliases: ['front squat'] },
  'Hack Squat': { aliases: ['machine hack squat'] },
  'Leg Press': { aliases: ['leg press machine'] },
  'Goblet Squat': { aliases: ['goblet'] },
  'Split Squat with Dumbbells': {
    name: 'Bulgarian Split Squat (Dumbbell)',
    aliases: ['bss', 'rfess', 'rear foot elevated split squat', 'split squat'],
  },
  'Smith Single-Leg Split Squat': { name: 'Bulgarian Split Squat (Smith Machine)', aliases: ['smith split squat'] },
  'Bodyweight Squat': { aliases: ['air squat'] },
  'Dumbbell Lunges': { name: 'Lunge (Dumbbell)', aliases: ['db lunge'] },
  'Dumbbell Rear Lunge': { aliases: ['reverse lunge'] },
  'Leg Extensions': { aliases: ['quad extension', 'knee extension'] },
  'Lying Leg Curls': { aliases: ['hamstring curl'] },
  'Seated Leg Curl': { aliases: ['hamstring curl'] },
  'Standing Calf Raises': { aliases: ['calf raise'] },
  'Thigh Abductor': { name: 'Hip Abduction (Machine)', aliases: ['abductor machine'] },
  'Thigh Adductor': { name: 'Hip Adduction (Machine)', aliases: ['adductor machine'] },
  'Natural Glute Ham Raise': { aliases: ['nordic curl', 'nordic hamstring curl', 'nordics'] },
  'Glute Ham Raise': { name: 'Glute Ham Raise', kind: 'bodyweight_reps', equipment: 'bodyweight', aliases: ['ghr'] },
  'Split Squats': { name: 'Split Squat', kind: 'bodyweight_reps', equipment: 'bodyweight' },
  'Calf Raise On A Dumbbell': { name: 'Single-Leg Calf Raise on a Dumbbell' },
  'One-Legged Cable Kickback': { aliases: ['cable glute kickback'] },

  // Hinge
  'Barbell Deadlift': { name: 'Deadlift (Barbell)', aliases: ['dl', 'conventional deadlift'] },
  'Romanian Deadlift': { name: 'Romanian Deadlift (Barbell)', aliases: ['rdl'] },
  'Stiff-Legged Barbell Deadlift': { aliases: ['sldl', 'stiff leg deadlift'] },
  'Stiff-Legged Dumbbell Deadlift': { aliases: ['db sldl'] },
  'Smith Machine Stiff-Legged Deadlift': { aliases: ['smith rdl'] },
  'Sumo Deadlift': { aliases: ['sumo'] },
  'Trap Bar Deadlift': { name: 'Trap Bar Deadlift', equipment: 'barbell', aliases: ['hex bar deadlift'] },
  'Rack Pulls': { aliases: ['block pull'] },
  'Barbell Hip Thrust': { name: 'Hip Thrust (Barbell)', aliases: ['glute thrust'] },
  'Hyperextensions (Back Extensions)': { name: 'Back Extension', aliases: ['hyperextension', 'back raise'] },
  'Pull Through': { aliases: ['cable pull through'] },

  // Shoulders
  'Standing Military Press': {
    name: 'Overhead Press (Barbell)',
    aliases: ['ohp', 'military press', 'strict press', 'standing press'],
  },
  'Barbell Shoulder Press': { name: 'Seated Overhead Press (Barbell)', aliases: ['seated ohp', 'seated shoulder press'] },
  'Dumbbell Shoulder Press': { name: 'Shoulder Press (Dumbbell)', aliases: ['db ohp', 'db shoulder press', 'overhead press'] },
  'Arnold Dumbbell Press': { name: 'Arnold Press (Dumbbell)' },
  'Machine Shoulder (Military) Press': { name: 'Shoulder Press (Machine)', aliases: ['machine ohp', 'machine military press'] },
  'Side Lateral Raise': { name: 'Lateral Raise (Dumbbell)', aliases: ['side raise', 'lat raise', 'side lateral raise'] },
  'Standing Low-Pulley Deltoid Raise': {
    name: 'Lateral Raise (Cable)',
    aliases: ['cable lateral raise', 'single-arm cable lateral raise'],
  },
  'Front Dumbbell Raise': { aliases: ['front raise'] },
  'Face Pull': { aliases: ['facepull', 'rope face pull'] },
  'Reverse Flyes': { name: 'Reverse Fly (Dumbbell)', aliases: ['rear delt fly', 'rear delt raise'] },
  'Upright Barbell Row': { aliases: ['upright row'] },
  'Barbell Shrug': { aliases: ['shrugs'] },
  'Calf-Machine Shoulder Shrug': { name: 'Shoulder Shrug (Calf Machine)' },
  'One-Arm Side Laterals': { name: 'One-Arm Lateral Raise (Dumbbell)' },
  'Side Laterals to Front Raise': { name: 'Lateral to Front Raise (Dumbbell)' },
  'Two-Arm Kettlebell Jerk': { name: 'Two-Arm Jerk (Kettlebell)' },
  'Front Two-Dumbbell Raise': { name: 'Front Raise - Both Arms (Dumbbell)' },
  'Single Dumbbell Raise': { name: 'Front Raise - Single Dumbbell' },
  'Dumbbell Raise': { name: 'Standing Side Raise (Dumbbell)' },
  'Decline Smith Press': { name: 'Decline Bench Press (Smith Machine)' },

  // Back
  Pullups: { name: 'Pull-Up', aliases: ['pullup'] },
  'Chin-Up': { aliases: ['chinup'] },
  'Wide-Grip Lat Pulldown': { name: 'Lat Pulldown (Cable)', aliases: ['pulldown', 'lat pull', 'lpd', 'wide grip lat pulldown'] },
  'Close-Grip Front Lat Pulldown': { aliases: ['close grip pulldown'] },
  'V-Bar Pulldown': { aliases: ['neutral grip pulldown'] },
  'Underhand Cable Pulldowns': { aliases: ['reverse grip pulldown', 'supinated pulldown'] },
  'Straight-Arm Pulldown': { aliases: ['lat pushdown', 'straight arm pushdown'] },
  'Seated Cable Rows': { name: 'Seated Row (Cable)', aliases: ['cable row', 'seated cable row', 'low row'] },
  'Bent Over Barbell Row': { name: 'Bent Over Row (Barbell)', aliases: ['barbell row', 'bb row', 'bent row'] },
  'One-Arm Dumbbell Row': { name: 'One-Arm Row (Dumbbell)', aliases: ['db row', 'dumbbell row', 'single arm row', 'kroc row'] },
  'Dumbbell Incline Row': { aliases: ['chest supported row', 'incline db row'] },
  'T-Bar Row with Handle': { aliases: ['t bar row', 'tbar row'] },
  'Lying T-Bar Row': { aliases: ['chest supported t-bar row'] },
  'Bent Over One-Arm Long Bar Row': { aliases: ['landmine row', 'meadows row'] },
  'Lying Cambered Barbell Row': { aliases: ['seal row'] },
  'Bent Over Two-Dumbbell Row': { name: 'Bent Over Row (Dumbbell)', aliases: ['db bent over row'] },
  'Bent Over Two-Dumbbell Row With Palms In': { name: 'Bent Over Row - Palms In (Dumbbell)' },
  'Inverted Row': { aliases: ['australian pull-up', 'body row'] },
  'Leverage Iso Row': { aliases: ['hammer strength row', 'machine row'] },

  // Arms
  'Barbell Curl': { name: 'Biceps Curl (Barbell)', aliases: ['barbell curl', 'bb curl'] },
  'Dumbbell Bicep Curl': { name: 'Biceps Curl (Dumbbell)', aliases: ['db curl', 'dumbbell curl'] },
  'Hammer Curls': { aliases: ['hammers'] },
  'EZ-Bar Curl': { aliases: ['ez curl'] },
  'Preacher Curl': { aliases: ['scott curl'] },
  'Incline Dumbbell Curl': { aliases: ['incline curl'] },
  'Triceps Pushdown': { aliases: ['pushdown', 'pressdown', 'cable pushdown'] },
  'Triceps Pushdown - Rope Attachment': { aliases: ['rope pushdown'] },
  'Lying Triceps Press': { aliases: ['skullcrusher', 'skull crusher', 'lying triceps extension'] },
  'EZ-Bar Skullcrusher': { aliases: ['skull crusher'] },
  'Cable Rope Overhead Triceps Extension': { aliases: ['rope overhead extension'] },
  'Tricep Dumbbell Kickback': { name: 'Triceps Kickback (Dumbbell)', aliases: ['kickback'] },
  'Standing Dumbbell Triceps Extension': { aliases: ['overhead triceps extension', 'french press'] },

  // Core
  Plank: { aliases: ['front plank'] },
  'Side Bridge': { name: 'Side Plank', aliases: ['side bridge'] },
  'Hanging Leg Raise': { aliases: ['hlr'] },
  'Ab Roller': { name: 'Ab Wheel Rollout', aliases: ['ab wheel', 'rollout'] },
  'Cable Crunch': { aliases: ['kneeling cable crunch'] },
  'Knee/Hip Raise On Parallel Bars': { name: "Captain's Chair Knee Raise", aliases: ['vertical knee raise'] },
  'Air Bike': { name: 'Bicycle Crunch' },

  // Cardio
  'Running, Treadmill': { name: 'Running (Treadmill)', aliases: ['run', 'treadmill', 'jog'] },
  'Rowing, Stationary': { name: 'Rowing (Machine)', aliases: ['rower', 'erg', 'row machine', 'concept2'] },
  Bicycling: { name: 'Cycling (Outdoor)', aliases: ['bike', 'ride'] },
  'Bicycling, Stationary': { name: 'Cycling (Stationary)', aliases: ['stationary bike', 'exercise bike', 'spin bike'] },
  'Recumbent Bike': { name: 'Cycling (Recumbent)' },
  'Elliptical Trainer': { aliases: ['elliptical', 'cross trainer'] },
  'Walking, Treadmill': { name: 'Walking (Treadmill)', aliases: ['incline walk', 'treadmill walk'] },
  'Trail Running/Walking': { name: 'Trail Running / Walking' },
  'Rope Jumping': { name: 'Jump Rope', aliases: ['skipping'] },
  Stairmaster: { aliases: ['stair climber'] },
  "Farmer's Walk": { aliases: ['farmer carry', 'farmers carry'] },
  'Balance Board': { kind: 'duration' },
  'Front Cone Hops (or hurdle hops)': { name: 'Front Cone Hops' },
}

/** Popular gym exercises missing from free-exercise-db. Ids: lib:extra_<slug>. */
const EXTRAS = [
  { slug: 'pendlay_row', name: 'Pendlay Row (Barbell)', kind: 'weight_reps', equipment: 'barbell', primary: ['middle back'], secondary: ['lats', 'lower back', 'biceps'], aliases: ['pendlay'] },
  { slug: 'romanian_deadlift_dumbbell', name: 'Romanian Deadlift (Dumbbell)', kind: 'weight_reps', equipment: 'dumbbell', primary: ['hamstrings'], secondary: ['glutes', 'lower back'], aliases: ['rdl', 'db rdl'] },
  { slug: 'single_leg_romanian_deadlift', name: 'Single-Leg Romanian Deadlift (Dumbbell)', kind: 'weight_reps', equipment: 'dumbbell', primary: ['hamstrings'], secondary: ['glutes', 'lower back'], aliases: ['single leg rdl', 'sl rdl'] },
  { slug: 'walking_lunge_dumbbell', name: 'Walking Lunge (Dumbbell)', kind: 'weight_reps', equipment: 'dumbbell', primary: ['quadriceps'], secondary: ['glutes', 'hamstrings'], aliases: ['db walking lunge'] },
  { slug: 'kettlebell_swing', name: 'Swing (Kettlebell)', kind: 'weight_reps', equipment: 'kettlebell', primary: ['glutes'], secondary: ['hamstrings', 'lower back', 'shoulders'], aliases: ['kettlebell swing', 'kb swing', 'russian swing'] },
  { slug: 'landmine_press', name: 'Landmine Press (Barbell)', kind: 'weight_reps', equipment: 'barbell', primary: ['shoulders'], secondary: ['chest', 'triceps'] },
  { slug: 'smith_machine_shrug', name: 'Shrug (Smith Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['traps'], secondary: [] },
  { slug: 'smith_machine_hip_thrust', name: 'Hip Thrust (Smith Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['glutes'], secondary: ['hamstrings'] },
  { slug: 'smith_machine_lunge', name: 'Lunge (Smith Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['quadriceps'], secondary: ['glutes', 'hamstrings'] },
  { slug: 'hip_thrust_machine', name: 'Hip Thrust (Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['glutes'], secondary: ['hamstrings'], aliases: ['glute drive'] },
  { slug: 'pendulum_squat', name: 'Pendulum Squat (Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['quadriceps'], secondary: ['glutes'] },
  { slug: 'belt_squat', name: 'Belt Squat (Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['quadriceps'], secondary: ['glutes', 'hamstrings'] },
  { slug: 'seated_row_machine', name: 'Seated Row (Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['middle back'], secondary: ['lats', 'biceps'], aliases: ['machine row'] },
  { slug: 'lateral_raise_machine', name: 'Lateral Raise (Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['shoulders'], secondary: [] },
  { slug: 'incline_chest_press_machine', name: 'Incline Chest Press (Machine)', kind: 'weight_reps', equipment: 'machine', primary: ['chest'], secondary: ['shoulders', 'triceps'], aliases: ['machine incline press'] },
  { slug: 'preacher_curl_dumbbell', name: 'Preacher Curl (Dumbbell)', kind: 'weight_reps', equipment: 'dumbbell', primary: ['biceps'], secondary: [] },
  { slug: 'bayesian_curl', name: 'Bayesian Curl (Cable)', kind: 'weight_reps', equipment: 'cable', primary: ['biceps'], secondary: [] },
  { slug: 'triceps_kickback_cable', name: 'Triceps Kickback (Cable)', kind: 'weight_reps', equipment: 'cable', primary: ['triceps'], secondary: [], aliases: ['cable kickback'] },
  { slug: 'assisted_pull_up_machine', name: 'Assisted Pull-Up (Machine)', kind: 'bodyweight_reps', equipment: 'machine', primary: ['lats'], secondary: ['biceps', 'middle back'], aliases: ['gravitron', 'assisted chin-up'] },
  { slug: 'assisted_dip_machine', name: 'Assisted Dip (Machine)', kind: 'bodyweight_reps', equipment: 'machine', primary: ['triceps'], secondary: ['chest', 'shoulders'], aliases: ['gravitron dip'] },
  { slug: 'neutral_grip_pull_up', name: 'Neutral-Grip Pull-Up', kind: 'bodyweight_reps', equipment: 'bodyweight', primary: ['lats'], secondary: ['biceps', 'middle back'], aliases: ['hammer grip pull-up'] },
  { slug: 'hanging_knee_raise', name: 'Hanging Knee Raise', kind: 'bodyweight_reps', equipment: 'bodyweight', primary: ['abdominals'], secondary: [] },
  { slug: 'toes_to_bar', name: 'Toes to Bar', kind: 'bodyweight_reps', equipment: 'bodyweight', primary: ['abdominals'], secondary: ['lats', 'forearms'], aliases: ['t2b', 'ttb'] },
  { slug: 'pike_push_up', name: 'Pike Push-Up', kind: 'bodyweight_reps', equipment: 'bodyweight', primary: ['shoulders'], secondary: ['triceps', 'chest'] },
  { slug: 'pistol_squat', name: 'Pistol Squat', kind: 'bodyweight_reps', equipment: 'bodyweight', primary: ['quadriceps'], secondary: ['glutes', 'hamstrings'] },
  { slug: 'burpee', name: 'Burpee', kind: 'bodyweight_reps', equipment: 'bodyweight', primary: ['quadriceps'], secondary: ['chest', 'shoulders', 'triceps', 'abdominals'] },
  { slug: 'wall_sit', name: 'Wall Sit', kind: 'duration', equipment: 'bodyweight', primary: ['quadriceps'], secondary: ['glutes'] },
  { slug: 'dead_hang', name: 'Dead Hang', kind: 'duration', equipment: 'bodyweight', primary: ['forearms'], secondary: ['lats', 'shoulders'], aliases: ['bar hang'] },
  { slug: 'hollow_body_hold', name: 'Hollow Body Hold', kind: 'duration', equipment: 'bodyweight', primary: ['abdominals'], secondary: [], aliases: ['hollow hold'] },
  { slug: 'running_outdoor', name: 'Running (Outdoor)', kind: 'distance', equipment: 'other', primary: ['quadriceps'], secondary: ['hamstrings', 'calves', 'glutes'], aliases: ['run', 'jog'] },
  { slug: 'walking_outdoor', name: 'Walking (Outdoor)', kind: 'distance', equipment: 'other', primary: ['quadriceps'], secondary: ['hamstrings', 'calves', 'glutes'], aliases: ['walk', 'hike'] },
  { slug: 'swimming', name: 'Swimming', kind: 'distance', equipment: 'other', primary: ['lats'], secondary: ['shoulders', 'chest', 'triceps'], aliases: ['swim'] },
  { slug: 'ski_erg', name: 'Ski Erg (Machine)', kind: 'distance', equipment: 'machine', primary: ['lats'], secondary: ['triceps', 'abdominals'], aliases: ['skierg'] },
  { slug: 'fan_bike', name: 'Fan Bike', kind: 'duration', equipment: 'machine', primary: ['quadriceps'], secondary: ['hamstrings', 'shoulders'], aliases: ['assault bike', 'air bike', 'echo bike'] },
]

// ---------------------------------------------------------------------------------------------
// Mapping rules
// ---------------------------------------------------------------------------------------------

const DISTANCE_CARDIO = /treadmill|rowing|bicycl|bike|elliptical|jogging|running|walking|skating/i
const TIMED = /\b(walk|carry|drags?|sled push|wind sprints|battling ropes|mountain climbers)\b/i
const BODYWEIGHT_NAME =
  /\b(pull[- ]?ups?|chin[- ]?ups?|chins?|dips?|push[- ]?ups?|muscle up|inverted row|rope climb|suspended|hyperextensions?|ab roller|parallel bars|bodyweight|mid row|london bridges|hamstring slides|high box squat|sit[- ]?ups?)\b/i

function kindFor(e) {
  const n = e.name
  if (e.category === 'cardio') return DISTANCE_CARDIO.test(n) ? 'distance' : 'duration'
  if (e.category === 'stretching') return 'duration'
  if (e.force === 'static') return 'duration' // planks, isometric holds, plate pinch …
  if (TIMED.test(n) && !/lunge|monster walk|curl/i.test(n)) return 'duration'
  if (e.equipment === 'body only' || e.equipment == null) return 'bodyweight_reps'
  if (e.equipment === 'exercise ball') return /weighted/i.test(n) ? 'weight_reps' : 'bodyweight_reps'
  // Name-based only where the dataset equipment is vague ("other"); a barbell/cable "dip" is still a lift.
  if (BODYWEIGHT_NAME.test(n) && ['other', 'kettlebells'].includes(e.equipment)) return 'bodyweight_reps'
  if (e.category === 'plyometrics' && e.equipment === 'other') return 'bodyweight_reps' // box jumps, hurdles …
  return 'weight_reps'
}

function equipmentFor(e, kind) {
  const mapped = e.equipment == null ? 'other' : EQUIPMENT_MAP[e.equipment]
  if (!mapped) throw new Error(`Unknown equipment "${e.equipment}" on ${e.id}`)
  if (/\bsmith\b/i.test(e.name)) return 'machine'
  // Pull-ups on a bar, dips on parallel bars, box jumps … are bodyweight work.
  if (kind === 'bodyweight_reps' && mapped === 'other') return 'bodyweight'
  return mapped
}

/** One dumbbell held with both hands → the logged weight is NOT per hand. */
const SINGLE_DUMBBELL = new Set([
  'Bent-Arm Dumbbell Pullover', 'Straight-Arm Dumbbell Pullover', 'Close-Grip Dumbbell Press', 'Dumbbell Seated Box Jump',
  'Plie Dumbbell Squat', 'Seated Triceps Press', 'Single Dumbbell Raise', 'Standing Dumbbell Triceps Extension',
  'Vertical Swing', 'Calf Raise On A Dumbbell',
])
const PER_HAND_KETTLEBELL = /one-arm|one arm|alternating|double|two-arm|two kettlebells|windmill|bent press|bottoms-up|arnold|seated press|turkish|floor press|seesaw|thruster|clean/i

function perHandFor(e, kind, equipment) {
  if (kind !== 'weight_reps') return false
  if (equipment === 'dumbbell') return !SINGLE_DUMBBELL.has(e.name)
  if (equipment === 'kettlebell') return PER_HAND_KETTLEBELL.test(e.name)
  return false
}

// ---------------------------------------------------------------------------------------------
// Name cleaning: "Barbell Bench Press - Medium Grip" → "Bench Press (Barbell)".
// Weighted (weight_reps) lifts move the equipment into a trailing "(Equipment)" suffix; everything
// else keeps a plain name. Plurals are singularised and casing / hyphenation normalised.
// ---------------------------------------------------------------------------------------------

const SMALL_WORDS = new Set(['a', 'an', 'and', 'or', 'of', 'on', 'the', 'to', 'with', 'from', 'in', 'into', 'for', 'at', 'by'])
const KEEP_UPPER = new Set(['JM', 'EZ', 'IT', 'SMR', 'T-Bar', 'V-Bar'])

const WORD_FIXES = [
  [/\bDumbell\b/gi, 'Dumbbell'],
  [/\bDB\b/g, 'Dumbbell'],
  [/\bE-?Z[- ]Bar\b/gi, 'EZ Bar'],
  [/\bPull[- ]?ups?\b/gi, 'Pull-Up'],
  [/\bPush[- ]?ups?\b/gi, 'Push-Up'],
  [/\bChin[- ]?ups?\b/gi, 'Chin-Up'],
  [/\bSit[- ]?ups?\b/gi, 'Sit-Up'],
  [/\bStep[- ]?ups?\b/gi, 'Step-Up'],
  [/\bBicep\b/gi, 'Biceps'],
  [/\bTricep\b/gi, 'Triceps'],
  [/\bFly(?:e|es|s)\b/gi, 'Fly'],
  [/\bCurls\b/gi, 'Curl'],
  [/\bRaises\b/gi, 'Raise'],
  [/\bExtensions\b/gi, 'Extension'],
  [/\bRows\b/gi, 'Row'],
  [/\bPresses\b/gi, 'Press'],
  [/\bSquats\b/gi, 'Squat'],
  [/\bLunges\b/gi, 'Lunge'],
  [/\bCrunches\b/gi, 'Crunch'],
  [/\bShrugs\b/gi, 'Shrug'],
  [/\bDeadlifts\b/gi, 'Deadlift'],
  [/\bPulldowns\b/gi, 'Pulldown'],
  [/\bSwings\b/gi, 'Swing'],
  [/\bDips\b/gi, 'Dip'],
  [/\bGood Mornings\b/gi, 'Good Morning'],
  [/\bPulls\b/gi, 'Pull'],
  [/\bKickbacks\b/gi, 'Kickback'],
  [/\bTwists\b/gi, 'Twist'],
  [/\bAdductions\b/gi, 'Adduction'],
  [/\bSkull ?Crusher\b/gi, 'Skullcrusher'],
  [/\bCross Over\b/gi, 'Crossover'],
  [/\bBent-Over\b/gi, 'Bent Over'],
  [/\b(One|Single) (Arm|Leg)\b/gi, '$1-$2'],
]

function titleCase(s) {
  let first = true
  return s.replace(/[A-Za-z0-9']+/g, (w, offset) => {
    const prev = s[offset - 1]
    const isWordStart = first || prev === ' ' || prev === '(' || prev === '/'
    first = false
    if (KEEP_UPPER.has(w)) return w
    const isLast = !/[A-Za-z0-9]/.test(s.slice(offset + w.length))
    if (isWordStart && !isLast && SMALL_WORDS.has(w.toLowerCase()) && offset > 0 && prev === ' ') return w.toLowerCase()
    return w[0].toUpperCase() + w.slice(1)
  })
}

/** Equipment label for the suffix and the words to remove from the base name. */
function equipmentLabel(raw, sourceEquipment, equipment) {
  if (/\bsmith\b/i.test(raw)) return { label: 'Smith Machine', strip: [/smith machine/i, /smith/i] }
  if (/\btrap bar\b/i.test(raw)) return { label: 'Trap Bar', strip: [/trap bar/i] }
  if (sourceEquipment === 'e-z curl bar' || /\bEZ Bar\b/i.test(raw)) return { label: 'EZ Bar', strip: [/EZ Bar/i, /barbell/i] }
  if (/^leverage\b/i.test(raw)) return { label: 'Leverage Machine', strip: [/leverage/i] }
  switch (equipment) {
    case 'barbell':
      return { label: 'Barbell', strip: [/barbell/i] }
    case 'dumbbell':
      return { label: 'Dumbbell', strip: [/dumbbells?/i] }
    case 'kettlebell':
      return { label: 'Kettlebell', strip: [/kettlebells?/i] }
    case 'cable':
      return { label: 'Cable', strip: [/cables?/i] }
    case 'machine':
      return { label: 'Machine', strip: [/machine/i] }
    case 'band':
      return { label: 'Band', strip: [/- with bands?/i, /with bands?/i, /bands?/i] }
    default:
      return null
  }
}

/** Remove `re` only where it is a standalone word not used as an object ("on a dumbbell"). */
function stripWord(s, re) {
  const source = new RegExp(`(^|\\s)(${re.source})(?=\\s|$)`, 'i')
  const m = source.exec(s)
  if (!m) return s
  const before = s.slice(0, m.index + m[1].length).trimEnd()
  if (/\b(a|an|the|on|of|off|from|to|two)$/i.test(before)) return s
  // "External Rotation with Cable" → "External Rotation"
  return `${before.replace(/\s+with$/i, '')} ${s.slice(m.index + m[0].length)}`.trim()
}

function cleanName(e, kind, equipment) {
  let s = e.name.trim().replace(/\s+/g, ' ')
  for (const [re, to] of WORD_FIXES) s = s.replace(re, to)
  s = s.replace(/ - Medium Grip$/i, '')
  s = s.replace(/^([^,]+), ([^,]+)$/, '$1 ($2)') // "Running, Treadmill" → "Running (Treadmill)"
  s = s.replace(/\s-(\S)/g, ' - $1') // "Extension -Pronated Grip"

  const eq = kind === 'weight_reps' ? equipmentLabel(s, e.equipment, equipment) : null
  if (eq) {
    // "Double Kettlebell Jerk" / "Two-Arm Kettlebell Row" → "Jerk (Double Kettlebell)".
    if (equipment === 'kettlebell' && /\b(double|two-arm|with two kettlebells)\b/i.test(s)) {
      eq.label = 'Double Kettlebell'
      s = s.replace(/\b(double|two-arm)\s+/i, '').replace(/\s*with two kettlebells/i, '')
    }
    for (const re of eq.strip) s = stripWord(s, re)
  }
  s = s.replace(/\s+-\s*$/, '').replace(/^\s*-\s+/, '').replace(/\s+/g, ' ').trim()
  s = titleCase(s)
  if (eq && !new RegExp(`\\b${eq.label}\\b`, 'i').test(s)) {
    s = s.replace(/\s*\(([^()]+)\)$/, ' - $1') // "Front Squat (Clean Grip)" → "Front Squat - Clean Grip (Barbell)"
    s = `${s} (${eq.label})`
  }
  return s
}

// ---------------------------------------------------------------------------------------------

function slugToId(slug) {
  if (!/^[a-z0-9_]+$/.test(slug)) throw new Error(`Bad extra slug ${slug}`)
  return `lib:extra_${slug}`
}

function normalizeName(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

async function loadSource() {
  const i = process.argv.indexOf('--input')
  if (i !== -1) return JSON.parse(await readFile(process.argv[i + 1], 'utf8'))
  console.log(`Downloading ${SOURCE_URL}`)
  const res = await fetch(SOURCE_URL)
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`)
  return res.json()
}

function uniq(list) {
  return [...new Set(list)]
}

async function main() {
  const source = await loadSource()
  const byName = new Map(source.map((e) => [e.name, e]))
  for (const key of Object.keys(OVERRIDES)) if (!byName.has(key)) throw new Error(`Override for unknown exercise "${key}"`)

  const exercises = []
  const instructions = {}
  let dropped = 0

  for (const e of source) {
    if (e.equipment === 'foam roll' || /-SMR$/.test(e.name)) {
      dropped++
      continue
    }
    const o = OVERRIDES[e.name] ?? {}
    const kind = o.kind ?? kindFor(e)
    const equipment = o.equipment ?? equipmentFor(e, kind)
    const name = o.name ?? cleanName(e, kind, equipment)
    const aliases = [...(o.aliases ?? [])]
    // Keep the original dataset name searchable when we renamed it substantially.
    if (o.name && normalizeName(o.name) !== normalizeName(e.name)) aliases.push(e.name.toLowerCase())
    const id = `lib:${e.id}`
    const imageCount = e.images.length
    e.images.forEach((p, n) => {
      if (p !== `${e.id}/${n}.jpg`) throw new Error(`Unexpected image path ${p} on ${e.id}`)
    })
    exercises.push({
      id,
      name,
      kind,
      equipment,
      primaryMuscles: uniq(e.primaryMuscles),
      secondaryMuscles: uniq(e.secondaryMuscles).filter((m) => !e.primaryMuscles.includes(m)),
      perHand: o.perHand ?? perHandFor(e, kind, equipment),
      ...(aliases.length ? { aliases: uniq(aliases) } : {}),
      ...(imageCount ? { images: imageCount } : {}),
    })
    if (e.instructions?.length) instructions[id] = e.instructions.map((t) => t.trim()).filter(Boolean)
  }

  for (const x of EXTRAS) {
    exercises.push({
      id: slugToId(x.slug),
      name: x.name,
      kind: x.kind,
      equipment: x.equipment,
      primaryMuscles: x.primary,
      secondaryMuscles: x.secondary,
      perHand: x.perHand ?? (x.kind === 'weight_reps' && x.equipment === 'dumbbell'),
      ...(x.aliases?.length ? { aliases: x.aliases } : {}),
    })
  }

  exercises.sort((a, b) => a.name.localeCompare(b.name))
  validate(exercises)

  // Compact rows (keeps the main bundle ~95 KB smaller than objects). Decoded by src/data/library/index.ts:
  // [sourceId, name, kind, equipment, primaryMuscles, secondaryMuscles, perHand 0|1, aliases | 0, imageCount]
  const lines = exercises.map((e) =>
    '  ' +
    JSON.stringify([
      e.id.slice('lib:'.length),
      e.name,
      e.kind,
      e.equipment,
      e.primaryMuscles,
      e.secondaryMuscles,
      e.perHand ? 1 : 0,
      e.aliases ?? 0,
      e.images ?? 0,
    ]),
  )
  await writeFile(join(OUT_DIR, 'exercises.json'), `[\n${lines.join(',\n')}\n]\n`)
  const instLines = Object.keys(instructions)
    .sort()
    .map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(instructions[id])}`)
  await writeFile(join(OUT_DIR, 'instructions.json'), `{\n${instLines.join(',\n')}\n}\n`)

  const count = (k) => exercises.reduce((m, e) => ((m[e[k]] = (m[e[k]] ?? 0) + 1), m), {})
  console.log(`Source ${source.length}, dropped ${dropped} foam-roll/SMR, extras ${EXTRAS.length} → ${exercises.length} exercises`)
  console.log('kinds', count('kind'))
  console.log('equipment', count('equipment'))
  console.log(`perHand ${exercises.filter((e) => e.perHand).length}, with aliases ${exercises.filter((e) => e.aliases).length}`)
}

function validate(exercises) {
  const ids = new Set()
  const names = new Map()
  const errors = []
  for (const e of exercises) {
    if (ids.has(e.id)) errors.push(`duplicate id ${e.id}`)
    ids.add(e.id)
    const key = normalizeName(e.name)
    if (names.has(key)) errors.push(`duplicate name "${e.name}" (${names.get(key)} / ${e.id})`)
    names.set(key, e.id)
    if (!KINDS.includes(e.kind)) errors.push(`${e.id}: bad kind ${e.kind}`)
    if (!EQUIPMENT.includes(e.equipment)) errors.push(`${e.id}: bad equipment ${e.equipment}`)
    if (!e.primaryMuscles.length) errors.push(`${e.id}: no primary muscle`)
    for (const m of [...e.primaryMuscles, ...e.secondaryMuscles]) if (!MUSCLES.includes(m)) errors.push(`${e.id}: bad muscle ${m}`)
    if (/\(\s*\)|\s{2}|^\s|\s$/.test(e.name)) errors.push(`${e.id}: messy name "${e.name}"`)
  }
  for (const s of SEED_IDS) if (!ids.has(`lib:${s}`)) errors.push(`seed id lib:${s} missing`)
  if (errors.length) throw new Error(`Library validation failed:\n  ${errors.join('\n  ')}`)
}

main().catch((err) => {
  console.error(err.message ?? err)
  process.exit(1)
})
