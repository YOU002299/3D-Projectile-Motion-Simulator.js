import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import {
    createSimulationState,
    stepSimulation,
    DEFAULT_PHYSICS_SETTINGS
} from './physics.js';

// Set up the scene and camera.
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x151515);

const camera = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000000
);

camera.position.set(10, 10, 10);

// Create the renderer and add it to the page.
const renderer = new THREE.WebGLRenderer({ antialias: true });

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

document.getElementById('app').appendChild(renderer.domElement);

// Set up camera movement and orbit controls.
const controls = new OrbitControls(camera, renderer.domElement);

controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = true;
controls.minDistance = 0.1;
controls.maxDistance = 1e12;

// Track the movement keys currently being held down.
const keys = {};

window.addEventListener('keydown', (event) => {
    // Don't move the camera while the user is typing.
    if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
    ) {
        return;
    }

    const key = event.key.toLowerCase();

    if (['w', 'a', 's', 'd', 'q', 'e'].includes(key)) {
        keys[key] = true;
    }
});

window.addEventListener('keyup', (event) => {
    keys[event.key.toLowerCase()] = false;
});

window.addEventListener('blur', () => {
    for (const key in keys) {
        keys[key] = false;
    }
});

// Move the camera and its target together.
function moveCamera() {
    const moveSpeed = 0.2;

    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);

    forward.y = 0;
    forward.normalize();

    const right = new THREE.Vector3()
        .crossVectors(forward, camera.up)
        .normalize();

    const movement = new THREE.Vector3();

    if (keys.w) movement.add(forward);
    if (keys.s) movement.sub(forward);
    if (keys.d) movement.add(right);
    if (keys.a) movement.sub(right);
    if (keys.e) movement.y += 1;
    if (keys.q) movement.y -= 1;

    if (movement.lengthSq() > 0) {
        movement.normalize().multiplyScalar(moveSpeed);

        camera.position.add(movement);
        controls.target.add(movement);
    }
}

// Basic scene lighting.
scene.add(new THREE.AmbientLight(0xffffff, 1));

// Each grid square has a fixed visual size.
// The axis intervals decide how many metres each square represents.
let xScale = 1;
let yScale = 1;
let zScale = 1;

const gridCellsPerSide = 100;
const gridSize = gridCellsPerSide * 2;

const axisGroup = new THREE.Group();
scene.add(axisGroup);

// The grid never changes size when the intervals change.
const gridHelper = new THREE.GridHelper(
    gridSize,
    gridSize,
    0x555555,
    0x333333
);

scene.add(gridHelper);

// Convert physical coordinates (metres) into displayed grid positions.
function toScenePosition(position) {
    return new THREE.Vector3(
        position.x / xScale,
        position.y / yScale,
        position.z / zScale
    );
}

// Create the three coordinate axes.
// These are the first three children of axisGroup.
function createAxisLines() {
    const axisLength = 1000;

    const axes = [
        { direction: new THREE.Vector3(1, 0, 0), color: 0xff4444 },
        { direction: new THREE.Vector3(0, 1, 0), color: 0x44ff44 },
        { direction: new THREE.Vector3(0, 0, 1), color: 0x4488ff }
    ];

    axes.forEach(({ direction, color }) => {
        const points = [
            direction.clone().multiplyScalar(-axisLength),
            direction.clone().multiplyScalar(axisLength)
        ];

        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const material = new THREE.LineBasicMaterial({ color });

        axisGroup.add(new THREE.Line(geometry, material));
    });
}

// Create a text label as a sprite.
function createLabel(text, color = '#ffffff') {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    canvas.width = 256;
    canvas.height = 128;

    context.font = 'Bold 48px Arial';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = color;

    context.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true
    });

    const sprite = new THREE.Sprite(material);
    sprite.scale.set(0.35, 0.175, 1);

    return sprite;
}

// Remove the old labels (everything after the three axis lines).
function clearAxisMarkers() {
    const labels = axisGroup.children.slice(3);

    labels.forEach(label => {
        axisGroup.remove(label);

        if (label.material.map) {
            label.material.map.dispose();
        }

        label.material.dispose();
    });
}

// Labels stay at fixed grid positions but show the scaled distance.
function createAxisMarkers() {
    clearAxisMarkers();

    const labelCount = 15;

    for (let i = -labelCount; i <= labelCount; i++) {
        if (i === 0) continue;

        const xLabel = createLabel(`${i * xScale}`, '#ff5555');
        xLabel.position.set(i, 0.4, 0);
        axisGroup.add(xLabel);

        const yLabel = createLabel(`${i * yScale}`, '#55ff55');
        yLabel.position.set(0.4, i, 0);
        axisGroup.add(yLabel);

        const zLabel = createLabel(`${i * zScale}`, '#5599ff');
        zLabel.position.set(0, 0.4, i);
        axisGroup.add(zLabel);
    }
}

// Keep the grid centred on the camera target.
function updateGridPosition() {
    gridHelper.position.x = Math.round(controls.target.x);
    gridHelper.position.z = Math.round(controls.target.z);
}

// Add the projectile to the scene.
const sphereMaterial = new THREE.MeshStandardMaterial({
    color: 0xff8800,
    roughness: 0.5
});

let sphereGeometry = new THREE.SphereGeometry(0.1, 32, 32);

const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
scene.add(sphere);

// Place the sphere at the display position of the simulation state.
function updateSphereDisplay() {
    sphere.position.copy(toScenePosition(simulationState.position));

    // The radius is in metres, so it is scaled like the positions.
    // (This stretches the sphere if the three intervals are different.)
    sphere.scale.set(1 / xScale, 1 / yScale, 1 / zScale);
}

// Trajectory line.
// physicalPoints stores real metres, displayPoints is what gets drawn.
const trajectoryMaterial = new THREE.LineBasicMaterial({
    color: 0x00ccff
});

const trajectoryGeometry = new THREE.BufferGeometry();

let trajectoryCapacity = 10000;
let trajectoryCount = 0;

let physicalPoints = new Float32Array(trajectoryCapacity * 3);
let displayPoints = new Float32Array(trajectoryCapacity * 3);

function attachDisplayBuffer() {
    const attribute = new THREE.BufferAttribute(displayPoints, 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    trajectoryGeometry.setAttribute('position', attribute);
}

attachDisplayBuffer();
trajectoryGeometry.setDrawRange(0, 0);

const trajectoryLine = new THREE.Line(trajectoryGeometry, trajectoryMaterial);

// The line can pass outside the bounding sphere as it grows, so don't cull it.
trajectoryLine.frustumCulled = false;
scene.add(trajectoryLine);

// Record a new physical position and its display position.
function addTrajectoryPoint(position) {
    // Double the buffers if the simulation runs for a long time.
    if (trajectoryCount >= trajectoryCapacity) {
        trajectoryCapacity *= 2;

        const newPhysical = new Float32Array(trajectoryCapacity * 3);
        const newDisplay = new Float32Array(trajectoryCapacity * 3);

        newPhysical.set(physicalPoints);
        newDisplay.set(displayPoints);

        physicalPoints = newPhysical;
        displayPoints = newDisplay;

        attachDisplayBuffer();
    }

    const i = trajectoryCount * 3;

    physicalPoints[i] = position.x;
    physicalPoints[i + 1] = position.y;
    physicalPoints[i + 2] = position.z;

    displayPoints[i] = position.x / xScale;
    displayPoints[i + 1] = position.y / yScale;
    displayPoints[i + 2] = position.z / zScale;

    trajectoryCount++;

    trajectoryGeometry.getAttribute('position').needsUpdate = true;
    trajectoryGeometry.setDrawRange(0, trajectoryCount);
}

// Redraw the whole path after an axis interval changes.
function updateTrajectoryScale() {
    for (let n = 0; n < trajectoryCount; n++) {
        const i = n * 3;

        displayPoints[i] = physicalPoints[i] / xScale;
        displayPoints[i + 1] = physicalPoints[i + 1] / yScale;
        displayPoints[i + 2] = physicalPoints[i + 2] / zScale;
    }

    trajectoryGeometry.getAttribute('position').needsUpdate = true;
}

// Clear the trajectory when starting a new simulation.
function clearTrajectory() {
    trajectoryCount = 0;
    trajectoryGeometry.setDrawRange(0, 0);
}

// Simulation inputs and controls.
let simulationState = createSimulationState();

const speedInput = document.getElementById('speedInput');
const elevationInput = document.getElementById('elevationInput');
const azimuthInput = document.getElementById('azimuthInput');
const radiusInput = document.getElementById('radiusInput');

const startButton = document.getElementById('startButton');
const pauseButton = document.getElementById('pauseButton');
const resetButton = document.getElementById('resetButton');

const simulationStatus = document.getElementById('simulationStatus');
const simulationTime = document.getElementById('simulationTime');

const positionX = document.getElementById('positionX');
const positionY = document.getElementById('positionY');
const positionZ = document.getElementById('positionZ');

const flightTimeText = document.getElementById('flightTime');
const maxHeightText = document.getElementById('maxHeight');
const flightRangeText = document.getElementById('flightRange');

// Show the projectile's real coordinates in metres.
function updateProjectileDisplay() {
    positionX.textContent = simulationState.position.x.toFixed(2);
    positionY.textContent = simulationState.position.y.toFixed(2);
    positionZ.textContent = simulationState.position.z.toFixed(2);
}

// Show the results once the projectile has landed
// Before that, just show dashes
function updateFlightResults() {
    if (!simulationState.finished) {
        flightTimeText.textContent = '-';
        maxHeightText.textContent = '-';
        flightRangeText.textContent = '-';
        return;
    }

    // Range is the horizontal distance from the launch point (the origin)
    // so it works for any azimuth angle
    const range = Math.sqrt(
        simulationState.position.x ** 2 +
        simulationState.position.z ** 2
    );

    flightTimeText.textContent = `${simulationState.elapsedTime.toFixed(2)} s`;
    maxHeightText.textContent = `${simulationState.maxHeight.toFixed(2)} m`;
    flightRangeText.textContent = `${range.toFixed(2)} m`;
}

// Prepare the projectile for a new simulation.
function resetSimulation() {
    const speed = Math.max(0, Number(speedInput.value) || 0);
    const elevation = Math.max(-90, Math.min(90, Number(elevationInput.value) || 0));
    const azimuth = Number(azimuthInput.value) || 0;

    const radius = Math.max(0.01, Number(radiusInput.value) || 0.1);

    radiusInput.value = radius;

    simulationState = createSimulationState({
        speed,
        elevationDeg: elevation,
        azimuthDeg: azimuth,
        radius
    });

    // Update the sphere if its radius has changed.
    sphereGeometry.dispose();
    sphereGeometry = new THREE.SphereGeometry(radius, 32, 32);
    sphere.geometry = sphereGeometry;

    updateSphereDisplay();
    updateProjectileDisplay();
    updateFlightResults();

    // Start a fresh trajectory at the initial position
    clearTrajectory();
    addTrajectoryPoint(simulationState.position);

    simulationStatus.textContent = 'Ready';
    simulationTime.textContent = 'Time: 0.00 s';
}

// Connect an axis slider and number input.
function connectAxisInputs(sliderId, inputId, updateFunction) {
    const slider = document.getElementById(sliderId);
    const input = document.getElementById(inputId);

    slider.addEventListener('input', () => {
        const value = Math.round(Number(slider.value));

        input.value = value;
        updateFunction(value);
    });

    input.addEventListener('change', () => {
        let value = Math.round(Number(input.value));

        if (!Number.isFinite(value)) {
            value = 1;
        }

        value = Math.max(1, Math.min(value, 1e12));

        input.value = value;

        // The slider stops at 100 but the input keeps the real value.
        slider.value = Math.min(value, 100);

        updateFunction(value);
    });
}

// Changing an interval only changes labels and display coordinates.
function refreshAfterScaleChange() {
    createAxisMarkers();
    updateSphereDisplay();
    updateTrajectoryScale();
}

connectAxisInputs('xSlider', 'xInput', (value) => {
    xScale = value;
    refreshAfterScaleChange();
});

connectAxisInputs('ySlider', 'yInput', (value) => {
    yScale = value;
    refreshAfterScaleChange();
});

connectAxisInputs('zSlider', 'zInput', (value) => {
    zScale = value;
    refreshAfterScaleChange();
});

// Show or hide the axes settings.
const axisButton = document.getElementById('axisButton');
const axisPanel = document.getElementById('axisPanel');

axisButton.addEventListener('click', () => {
    const isVisible = axisPanel.style.display === 'block';

    axisPanel.style.display = isVisible ? 'none' : 'block';
});

// Start or restart the simulation.
startButton.addEventListener('click', () => {
    if (simulationState.finished) {
        resetSimulation();
    }

    simulationState.running = true;
    simulationStatus.textContent = 'Running';
});

// Pause without removing the trajectory.
pauseButton.addEventListener('click', () => {
    simulationState.running = false;

    if (!simulationState.finished) {
        simulationStatus.textContent = 'Paused';
    }
});

// Reset the projectile and clear its trajectory.
resetButton.addEventListener('click', () => {
    simulationState.running = false;
    resetSimulation();
});

// Keep the camera and renderer correctly sized.
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Set up the initial scene (each of these runs once).
createAxisLines();
createAxisMarkers();
resetSimulation();

// Track the time between animation frames.
const clock = new THREE.Clock();

// Update the physics and render the scene.
function animate() {
    requestAnimationFrame(animate);

    moveCamera();
    controls.update();
    updateGridPosition();

    const deltaTime = Math.min(clock.getDelta(), 0.05);

    if (simulationState.running) {
        stepSimulation(
            simulationState,
            deltaTime,
            DEFAULT_PHYSICS_SETTINGS
        );

        updateSphereDisplay();
        updateProjectileDisplay();

        // Record each new position so the path follows the motion.
        addTrajectoryPoint(simulationState.position);

        simulationTime.textContent =
            `Time: ${simulationState.elapsedTime.toFixed(2)} s`;

        if (simulationState.finished) {
            simulationStatus.textContent = 'Finished';
            updateFlightResults();
        }
    }

    renderer.render(scene, camera);
}

animate();