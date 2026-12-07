const fs = require('fs');
const path = require('path');

// Get all backend route paths
const routesDir = path.join('C:\\Prasad\\RFIPL', 'backend', 'routes');
const routeFiles = fs.readdirSync(routesDir).filter(f => f.endsWith('.js'));

const backendRoutes = {};

routeFiles.forEach(file => {
    const content = fs.readFileSync(path.join(routesDir, file), 'utf-8');
    const routerName = file.replace('.js', '');
    const matches = content.match(/router\.(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/g) || [];
    const paths = matches.map(m => {
        const match = m.match(/['"]([^'"]+)['"]/);
        return match ? match[1] : null;
    }).filter(Boolean);
    backendRoutes[routerName] = paths;
});

// Get all frontend API paths
const apiDir = path.join('C:\\Prasad\\RFIPL', 'frontend', 'src', 'api');
const apiFiles = fs.readdirSync(apiDir).filter(f => f.endsWith('.js'));

const frontendApiCalls = {};

apiFiles.forEach(file => {
    const content = fs.readFileSync(path.join(apiDir, file), 'utf-8');
    const matches = content.match(/apiClient\(['"]([^'"]+)['"]/g) || [];
    const paths = matches.map(m => {
        const match = m.match(/['"]([^'"]+)['"]/);
        return match ? match[1] : null;
    }).filter(Boolean);
    frontendApiCalls[file.replace('.js', '')] = paths;
});

console.log("=== BACKEND ROUTES ANALYSIS ===");
let allBackendPaths = [];
for (const [router, paths] of Object.entries(backendRoutes)) {
    console.log(`\n${router}:`);
    paths.forEach(p => {
        console.log(`  ${p}`);
        allBackendPaths.push(p);
    });
}

console.log(`\n\nTotal unique backend routes: ${new Set(allBackendPaths).size}`);

console.log("\n\n=== FRONTEND API CALLS ANALYSIS ===");
let allFrontendPaths = [];
for (const [apiFile, paths] of Object.entries(frontendApiCalls)) {
    console.log(`\n${apiFile}:`);
    paths.forEach(p => {
        console.log(`  ${p}`);
        allFrontendPaths.push(p);
    });
}

console.log(`\n\nTotal unique frontend API paths: ${new Set(allFrontendPaths).size}`);

// Check connectivity
console.log("\n\n=== CONNECTIVITY ANALYSIS ===");
const backendSet = new Set(allBackendPaths);
const frontendSet = new Set(allFrontendPaths);

const connected = [...backendSet].filter(x => frontendSet.has(x));
const missingInFrontend = [...backendSet].filter(x => !frontendSet.has(x));
const missingInBackend = [...frontendSet].filter(x => !backendSet.has(x));

console.log(`\nBackend routes covered by frontend: ${connected.length}/${backendSet.size} (${(connected.length/backendSet.size*100).toFixed(1)}%)`);
console.log(`Backend routes NOT used in frontend: ${missingInFrontend.length}`);
if (missingInFrontend.length > 0) {
    console.log("Missing in frontend:");
    missingInFrontend.forEach(r => console.log(`  - ${r}`));
}

console.log(`\nFrontend API calls NOT in backend: ${missingInBackend.length}`);
if (missingInBackend.length > 0) {
    console.log("Missing in backend:");
    missingInBackend.forEach(r => console.log(`  - ${r}`));
}

// Module-by-module analysis
console.log("\n\n=== MODULE-BY-MODULE STATUS ===");
const modules = [
    'employees', 'auth', 'departments', 'designations', 'users', 
    'attendance', 'leave', 'payroll', 'salary', 'inventory',
    'customers', 'suppliers', 'production', 'quality', 'hr',
    'bonus', 'incentives', 'expense', 'stock', 'shifts'
];

modules.forEach(module => {
    const backendRoutesModule = [...backendSet].filter(r => r.includes(module) || r.startsWith(`/${module}`));
    const frontendModule = [...frontendSet].filter(r => r.includes(module));
    const connectedModule = backendRoutesModule.filter(r => frontendSet.has(r));
    
    console.log(`${module}:`);
    console.log(`  Backend routes: ${backendRoutesModule.length}`);
    console.log(`  Frontend API calls: ${frontendModule.length}`);
    console.log(`  Connected: ${connectedModule.length}`);
    if (backendRoutesModule.length > connectedModule.length) {
        const unconnected = backendRoutesModule.filter(r => !connectedModule.includes(r));
        console.log(`  Unconnected backend: ${unconnected.length}`);
        unconnected.slice(0, 3).forEach(r => console.log(`    - ${r}`));
    }
});