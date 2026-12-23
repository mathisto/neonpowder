# Riding falls and recovery

A board stays strapped to both boots in an ordinary fall. A controller still owns speed, all collision and bounce events, the bail timer and the moment steering returns. The shared Figure solver gives the player and crowd a powered ragdoll during the bail. The existing hunt sequence has its own solver and retains control of its own poses.

## Why this approach

On the original rider, a crash could finish a full rotation well before control returned. The same animated stance and a high rotation pivot could leave daylight below a fallen rider. The game already has a leg solver, a different stance for skis and equipment attached to the hands and feet. A second free rigid-body simulation would have to reconcile the board with two separate leg chains, the gameplay collision point, grab and pole transforms and the recovery timer on every frame.

In a wipeout, the pelvis relative to the bindings and each glove relative to its shoulder keep moving in world space as the board turns. Bounded springs respond to the sudden velocity change, gravity, landing jolts and pressure from the last support pass. Before the two-bone solves, the targets are constrained to the rider's local reach. Seven angular springs allow the spine to bend and twist, the head to lag and the elbows to flex. Integration steps are at most 1/120 second.

A glancing hit rolls onto a hip early. A square hit tips the rider forward. The controller integrates the damped rotation analytically, solves the time of bounce within the frame and uses the last 0.46 seconds to right the board. Contact spheres sample the terrain at posed joints and extremities. Six additional points cover the board edges. The deepest support moves board and rider together in world Y. The offset never changes the controller position.

The recorded clip already includes the final skin, crowd and board transforms. Playback uses those samples directly. Daily ghosts use a smaller riding state and cannot reproduce all impact details. No protocol, save format, GPU upload or shader changes were needed.

## Evidence behind the choices

- [Jakobsen, Advanced Character Physics](https://edelkas.github.io/n/files/bib/jakobsen.pdf), constraint and collision sections. Projection is a practical way to enforce a collision boundary. Rotating entire subtrees here preserves lengths directly, avoiding a distance solver for the bound legs.
- [Macklin et al., Small Steps in Physics Simulation, 2019](https://mmacklin.com/smallsteps.pdf), abstract and figure 1. Short substeps reduced constraint error in their XPBD experiments. Their examples concern other systems. The motor step and limits here were tested separately.
- [Catto, GDC 2012, Diablo 3 Ragdolls](https://media.gdcvault.com/gdc2012/slides/Programming%20Track/Catto_Erin_Diablo%203%20Ragdolls.pdf), introduction and integration discussion, and [Therriault, GDC 2015](https://media.gdcvault.com/gdc2015/presentations/Therriault_David_InYourHands.pdf#page=209), impact anticipation and powered constraints. Both address how physical response works with authored animation and game state. The important constraint here is the timed recovery.
- [Jolt maintainer discussion, driving ragdolls to animation](https://github.com/jrouwe/JoltPhysics/discussions/1448), motor limits and responsibility for tuning. Limiting the target matters as much as turning on the motor.
- [Forward and backward snowboard falls, 2012](https://pubmed.ncbi.nlm.nih.gov/22518945/), abstract. The laboratory trials started from rest. They offer a reason to distinguish directions but no defensible game-speed impact coefficients.

## What was checked

Run the crashPose unit tests with VERBOSE=1 to see individual traces. On a synthetic 27% slope with a small transverse ripple, an 18 m/s initial approach and a controlled tree collision, player and crowd Puppet each ran at 30, 60 and 144 Hz. For a square hit, the peak difference in left and right shoulder-to-wrist distance grew from 13-15 cm with the solver disabled to 36-38 cm enabled. The pelvis moved through a 25-27 cm range relative to the ankles. During the interval with 0.38-0.85 seconds of bail remaining, the closest sampled body point came within 2 mm of the surface in each case. Both variants retained the controller's roll.

Peak forward rotation was 5.74-5.77 radians for the square hit and 0.82-0.84 for glancing blows. Mirroring the collision normal reversed the hip landing. Tests also check finite transforms, segment lengths, board alignment when steering returns and that posing leaves the gameplay position, rotation and bail timer alone.

Terrain contact is sampled, uses a bounded vertical displacement and fades through recovery. Extreme ledges, contact between samples, unusual crowd height scales, clothing and equipment can still clip. There is no self-collision or individual obstacle collision for limbs. The angular motors approximate reaction around driven pivots, without a full coupled mass matrix. Physical controller feel, subjective acceptance and frame cost need separate checks.
