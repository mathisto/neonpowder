# Riding falls and recovery

A board stays strapped to both boots in an ordinary fall. A controller still owns speed, all collision and bounce events, the bail timer and the moment steering returns. The shared Figure solver gives the player and crowd a powered upper-body ragdoll during the bail. The existing hunt sequence has its own solver and retains control of its own poses.

## Why this approach

On the original rider, a crash could finish a full rotation well before control returned. The same animated stance and a high rotation pivot could leave daylight below a fallen rider. The game already has a leg solver, a different stance for skis and equipment attached to the hands and feet. A second free rigid-body simulation would have to reconcile the board with two separate leg chains, the gameplay collision point, grab and pole transforms and the recovery timer on every frame.

The alternative here uses nine angular degrees of freedom. Spine and shoulder swing, head pitch and elbow flex respond to gravity, deceleration, vertical impulse and pressure. Short angular integration steps of at most 1/120 second, joint stops and damped motors keep the existing rig connected. An actual turn replaces periodic flailing as the initial brace. The controller rolls onto a side after impact and rolls back onto the base as control returns. The arrival side for lateral crashes follows the collision normal. Contact spheres sample the terrain at posed joints and extremities. Six additional points cover the board edges. The deepest support moves board and rider together in world Y. The offset never changes the controller position.

The recorded clip already includes the final skin, crowd and board transforms. Playback uses those samples directly. Daily ghosts use a smaller riding state and cannot reproduce all impact details. No protocol, save format, GPU upload or shader changes were needed.

## Evidence behind the choices

- [Jakobsen, Advanced Character Physics](https://edelkas.github.io/n/files/bib/jakobsen.pdf), constraint and collision sections. Projection is a practical way to enforce a collision boundary. Rotating entire subtrees here preserves lengths directly, avoiding a distance solver for the bound legs.
- [Macklin et al., Small Steps in Physics Simulation, 2019](https://mmacklin.com/smallsteps.pdf), abstract and figure 1. Short substeps reduced constraint error in their XPBD experiments. Their examples concern other systems. The motor step and limits here were tested separately.
- [Catto, GDC 2012, Diablo 3 Ragdolls](https://media.gdcvault.com/gdc2012/slides/Programming%20Track/Catto_Erin_Diablo%203%20Ragdolls.pdf), introduction and integration discussion, and [Therriault, GDC 2015](https://media.gdcvault.com/gdc2015/presentations/Therriault_David_InYourHands.pdf#page=209), impact anticipation and powered constraints. Both address how physical response works with authored animation and game state. The important constraint here is the timed recovery.
- [Jolt maintainer discussion, driving ragdolls to animation](https://github.com/jrouwe/JoltPhysics/discussions/1448), motor limits and responsibility for tuning. Limiting the target matters as much as turning on the motor.
- [Forward and backward snowboard falls, 2012](https://pubmed.ncbi.nlm.nih.gov/22518945/), abstract. The laboratory trials started from rest. They offer a reason to distinguish directions but no defensible game-speed impact coefficients.

## What was checked

Run the crashPose unit tests with VERBOSE=1 to see the individual traces. On a synthetic 27% slope with a small transverse ripple, an 18 m/s initial approach and a controlled collision, player and actual crowd Puppet each ran at 30, 60 and 144 Hz. During the settled interval with 0.38–0.85 seconds of bail remaining, the closest sampled body point was 28–31 cm above the surface with the secondary solver disabled. With it enabled the gap reached zero within 2 mm in each case. Both variants retained the side roll. This isolates the support pass and is not a comparison against the whole prior build. Tests also check finite transforms, segment lengths, recovery and unchanged gameplay state.

Terrain contact is sampled, uses a bounded vertical displacement and fades through recovery. Extreme ledges, contact between samples, unusual crowd height scales, clothing and equipment can still clip. There is no self-collision or individual obstacle collision for limbs. The angular motors approximate reaction around driven pivots, without a full coupled mass matrix. Physical controller feel, subjective acceptance and frame cost need separate checks.
