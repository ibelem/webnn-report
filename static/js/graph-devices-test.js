const graphDeviceNames = ['gpu', 'cpu', 'npu'];
const graphDevicesTally = {};

// Any graph not running solely on the requested device counts as a fallback (including hybrid, e.g. gpu+cpu).
function isGraphDevicesFallback(requested, devices) {
	return devices.length !== 1 || devices[0] !== requested;
}

function formatGraphDevices(requested, devices) {
	if (!Array.isArray(devices)) {
		return 'n/a';
	}
	// The ONNX Runtime backend returns an empty list because it does not report per-graph devices yet.
	if (devices.length === 0) {
		return 'not reported';
	}
	const list = devices.join(', ');
	return isGraphDevicesFallback(requested, devices) ? `${list} (fallback)` : list;
}

function setGraphDevicesCell(id, text, title = '', fallback = text.includes('fallback')) {
	const el = document.getElementById(id);
	if (!el) return;
	el.textContent = text;
	el.setAttribute('title', title);
	el.classList.toggle('fallback', fallback);
}

// Builds a minimal graph per requested device and shows which devices MLGraph.devices reports.
async function runGraphDevicesTests(contextMap = {}) {
	for (const device of graphDeviceNames) {
		const context = contextMap[device];
		if (!context) {
			setGraphDevicesCell(`graph-devices-probe-${device}`, 'n/a', `${device.toUpperCase()} context not available.`);
			continue;
		}
		try {
			const builder = new MLGraphBuilder(context);
			const a = builder.input('A', { dataType: 'float16', shape: [1, 1, 4, 4] });
			const graph = await builder.build({ o: builder.add(a, a) });
			const devices = graph.devices;
			setGraphDevicesCell(
				`graph-devices-probe-${device}`,
				formatGraphDevices(device, devices),
				`Requested ${device}; graph.devices = ${JSON.stringify(devices ?? null)}`
			);
		} catch (error) {
			console.warn(`graph.devices probe failed on ${device}:`, error);
			setGraphDevicesCell(`graph-devices-probe-${device}`, 'fail', error.message ?? String(error));
		}
	}
}

function recordGraphDevices(device, op, devices) {
	if (!Array.isArray(devices) || devices.length === 0) return;
	const tally = graphDevicesTally[device] ?? (graphDevicesTally[device] = { counts: {}, fallbackOps: [] });
	const key = [...devices].sort().join('+') || 'none';
	tally.counts[key] = (tally.counts[key] ?? 0) + 1;
	if (isGraphDevicesFallback(device, devices)) {
		tally.fallbackOps.push(`${op} (${key})`);
	}
}

function renderGraphDevicesTally() {
	for (const device of graphDeviceNames) {
		const tally = graphDevicesTally[device];
		if (!tally) {
			setGraphDevicesCell(`graph-devices-ops-${device}`, 'n/a');
			continue;
		}
		const text = Object.entries(tally.counts).map(([key, count]) => `${key} \u00d7${count}`).join(', ');
		const title = tally.fallbackOps.length
			? `Ops not executed solely on ${device}: ${tally.fallbackOps.join(', ')}`
			: `All op graphs executed on ${device}`;
		setGraphDevicesCell(`graph-devices-ops-${device}`, text, title, tally.fallbackOps.length > 0);
	}
}
