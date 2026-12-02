const operationTests = (() => {
	if (typeof window === 'undefined') {
		return {};
	}
	if (!window.operationTests) {
		window.operationTests = {};
	}
	const store = window.operationTests;
	if (typeof window.registerOperationTest !== 'function') {
		window.registerOperationTest = function registerOperationTest(name, spec) {
			if (!name) {
				throw new Error('Operation name is required.');
			}
			if (!spec || typeof spec !== 'object') {
				throw new Error('Operation spec must be an object.');
			}
			if (store[name]) {
				console.warn(`Operation test "${name}" is being overwritten.`);
			}
			store[name] = spec;
		};
	}
	return store;
})();

function setOperationStatus(device, op, status, message = '') {
	const el = document.getElementById(`${device}-op-${op}`);
	if (!el) return;
	el.classList.remove('na');
	if (!message) {
		el.removeAttribute('title');
	} else {
		el.setAttribute('title', message);
	}
	const elSvg = el.querySelector('svg');
	if (!elSvg) {
		if (status === 'pass') {
			el.textContent = 'pass';
		} else if (status === 'fail') {
			el.textContent = 'fail';
		} else {
			el.textContent = 'n/a';
			el.classList.add('na');
		}
		return;
	}
	if (status === 'pass') {
		elSvg.setAttribute('class', 'pass');
	} else if (status === 'fail') {
		elSvg.setAttribute('class', 'fail');
	} else {
		elSvg.setAttribute('class', 'na');
	}
}

async function runSingleOperationTest(context, opName, testSpec, meta = {}) {
	const builder = new MLGraphBuilder(context);
	const operands = {};
	const inputTensors = {};
	for (const [name, spec] of Object.entries(testSpec.inputs)) {
		const normalized = normalizeDescriptor(spec);
		const data = createTypedArrayFromSpec(spec);
		const expectedLength = product(normalized.shape);
		if (data.length !== expectedLength) {
			throw new Error(`Input ${name} for ${opName} expects ${expectedLength} values but received ${data.length}.`);
		}
		const descriptor = { dataType: normalized.dataType, shape: normalized.shape };
		if (testSpec.useInputTensors) {
			// Chromium returns zeros for a constant float16 -> float32 cast, so feed data through a graph input like WPT does.
			operands[name] = builder.input(name, descriptor);
			const tensor = await context.createTensor({ ...descriptor, writable: true });
			context.writeTensor(tensor, data);
			inputTensors[name] = tensor;
		} else {
			operands[name] = builder.constant(descriptor, data);
		}
	}

	const outputOperand = testSpec.build(builder, operands);
	const graph = await builder.build({ output: outputOperand });
	meta.devices = graph.devices;
	const outputDescriptor = normalizeDescriptor(testSpec.expected);
	const expectedLength = product(outputDescriptor.shape);
	const expected = createTypedArrayFromSpec(testSpec.expected);
	if (expected.length !== expectedLength) {
		throw new Error(`Expected data for ${opName} should contain ${expectedLength} values but has ${expected.length}.`);
	}

	const actual = await readGraphOutput(context, graph, outputDescriptor, 'output', inputTensors);
	return compareWithTolerance(actual, expected, outputDescriptor.dataType);
}

async function runOperationTests(contextMap = {}) {
	const devices = ['gpu', 'cpu', 'npu'];
	const operationNames = Object.keys(operationTests);
	if (operationNames.length === 0) {
		console.warn('No operation tests registered.');
		return;
	}
	for (const device of devices) {
		const context = contextMap[device];
		for (const op of operationNames) {
			const meta = {};
			const withDevices = text => {
				const actual = Array.isArray(meta.devices) ? (meta.devices.join(', ') || 'none') : 'n/a';
				return `${text}\nExpected device: ${device}\nActual device: ${actual}`;
			};
			if (!context) {
				setOperationStatus(device, op, 'na', withDevices(`WebNN ${device.toUpperCase()}: Not Supported - Context not available.`));
				continue;
			}
			try {
				const result = await runSingleOperationTest(context, op, operationTests[op], meta);
				if (typeof recordGraphDevices === 'function') {
					recordGraphDevices(device, op, meta.devices);
				}
				if (result.pass) {
					setOperationStatus(device, op, 'pass', withDevices(`WebNN ${device.toUpperCase()}: Passed`));
				} else {
					setOperationStatus(device, op, 'fail', withDevices(`WebNN ${device.toUpperCase()}: Failed - ${result.message}`));
				}
			} catch (error) {
				console.error(`Operation test failed for ${op} on ${device}:`, error);
				setOperationStatus(device, op, 'fail', withDevices(`WebNN ${device.toUpperCase()}: Failed - ${error.message ?? 'Operation test failed.'}`));
			}
		}
	}
}
