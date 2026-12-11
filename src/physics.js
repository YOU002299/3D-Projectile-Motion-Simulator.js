// Default physics settings
export const DEFAULT_PHYSICS_SETTINGS = {
    gravity: 9.81,
    groundHeight: 0
};

// Create the initial simulation state
export function createSimulationState({
    speed = 10,
    elevationDeg = 45,
    azimuthDeg = 0,
    radius = 0.1
} = {}) {
    // Convert degrees to radians
    const elevation = elevationDeg * Math.PI / 180;
    const azimuth = azimuthDeg * Math.PI / 180;

    // Calculate initial velocity components
    const horizontalSpeed = speed * Math.cos(elevation);

    return {
        position: {
            x: 0,
            y: radius,
            z: 0
        },
        velocity: {
            x: horizontalSpeed * Math.cos(azimuth),
            y: speed * Math.sin(elevation),
            z: horizontalSpeed * Math.sin(azimuth)
        },
        object: {
            radius: radius
        },
        elapsedTime: 0,
        maxHeight: radius,
        running: false,
        finished: false
    };
}

// Advance the simulation by one time step
export function stepSimulation(state, dt, settings = DEFAULT_PHYSICS_SETTINGS) {
    if (!state.running || state.finished) {
        return state;
    }

    if (!Number.isFinite(dt) || dt <= 0) {
        return state;
    }

    // Keep individual steps small
    dt = Math.min(dt, 0.05);

    // Remember where the projectile was before this step
    // so the exact landing point can be worked out later
    const oldX = state.position.x;
    const oldY = state.position.y;
    const oldZ = state.position.z;

    // Layer 1: Constant downward gravity
    const accelerationY = -settings.gravity;

    // Update position using s = ut + 1/2 at^2
    // this is exact while the acceleration is constant
    state.position.x += state.velocity.x * dt;
    state.position.y += state.velocity.y * dt + 0.5 * accelerationY * dt * dt;
    state.position.z += state.velocity.z * dt;

    // Update velocity using v = u + at
    state.velocity.y += accelerationY * dt;

    // Update simulation time
    state.elapsedTime += dt;

    // Keep track of the highest point reached
    state.maxHeight = Math.max(state.maxHeight, state.position.y);

    // Ground collision
    const groundLevel = settings.groundHeight + state.object.radius;

    if (state.position.y <= groundLevel) {
        // The step usually takes the ball slightly below the ground
        // now it works out what fraction of the step it took to reach the ground
        // then moves back along the step to that point
        const fallDistance = oldY - state.position.y;
        let fraction = 0;

        if (fallDistance > 0) {
            fraction = (oldY - groundLevel) / fallDistance;
            fraction = Math.max(0, Math.min(1, fraction));
        }

        state.position.x = oldX + (state.position.x - oldX) * fraction;
        state.position.z = oldZ + (state.position.z - oldZ) * fraction;
        state.position.y = groundLevel;

        // Only part of the last step actually happened
        state.elapsedTime -= dt * (1 - fraction);

        state.velocity.x = 0;
        state.velocity.y = 0;
        state.velocity.z = 0;

        state.running = false;
        state.finished = true;
    }

    return state;
}