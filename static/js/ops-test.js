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

// Mirrors the tolerances of the WPT conformance tests (reference/resources/utils.js and each test file).
const fixedUlpTolerances = {
	add: 1, sub: 1, mul: 1, div: 2, reciprocal: 2, sqrt: 1, log: 8,
	pow: { float32: 32, float16: 2 },
	exp: { float32: 32, float16: 1 },
	batchNormalization: 6,
	elu: 18, gelu: 18, hardSigmoid: 2, hardSwish: 4, linear: 2, prelu: 1, softplus: 18, softsign: 3, tanh: 16,
	leakyRelu: { float32: 1, float16: 2 },
	sigmoid: { float32: 34, float16: 10 },
	dequantizeLinear: 1, quantizeLinear: 1,
	layerNormalization: { float32: 14, float16: 30 },
	instanceNormalization: { float32: 840, float16: 8400 },
	gruCell: 3, gru: 6, lstmCell: 1,
	lstm: { float32: 3, float16: 10 },
	cast: { float32: 1, float16: 1 }
};

const absoluteTolerances = {
	cos: { float32: 2 ** -10, float16: 2 ** -7 },
	sin: { float32: 2 ** -10, float16: 2 ** -7 },
	erf: { float32: 1 / 1024, float16: 1 / 512 },
	tan: { float32: 1 / 1024, float16: 1 / 512 }
};

function getOperationTolerance(opName, testSpec, dataType) {
	const pick = entry => (typeof entry === 'object' ? entry[dataType] : entry);
	const inputs = Object.values(testSpec.inputs).map(spec => normalizeDescriptor(spec).shape);
	const buildSource = String(testSpec.build);
	const parseList = pattern => {
		const match = buildSource.match(pattern);
		return match ? match[1].split(',').map(item => Number(item.trim())).filter(Number.isInteger) : null;
	};
	const dimsOf = (shape, axes) => (axes ?? shape.map((_, index) => index)).map(axis => shape[axis < 0 ? axis + shape.length : axis]);
	const ulp = value => ({ metricType: 'ULP', value: value ?? 0 });

	if (absoluteTolerances[opName]) {
		return { metricType: 'ATOL', value: pick(absoluteTolerances[opName]) ?? 0 };
	}
	if (fixedUlpTolerances[opName] !== undefined) {
		return ulp(pick(fixedUlpTolerances[opName]));
	}
	const first = inputs[0] ?? [];
	switch (opName) {
		case 'matmul':
			return ulp(first[first.length - 1] * 2);
		case 'gemm':
			return ulp(first[1] * 2 + (/c:/.test(buildSource) ? 1 : 0));
		case 'conv2d':
		case 'convTranspose2d': {
			const filter = inputs[1] ?? [];
			return ulp(filter[2] * filter[3] * first[1] * 2);
		}
		case 'averagePool2d':
		case 'l2Pool2d': {
			const window = parseList(/windowDimensions:\s*\[([^\]]*)\]/);
			return ulp((window ? window[0] * window[1] : first[2] * first[3]) + 2);
		}
		case 'softmax': {
			const axis = Number((buildSource.match(/softmax\(\s*\w+\s*,\s*(\d+)/) ?? [])[1] ?? 1);
			return ulp(first[axis] * 3 + 3);
		}
		case 'cumulativeSum': {
			const axis = Number((buildSource.match(/cumulativeSum\(\s*\w+\s*,\s*(\d+)/) ?? [])[1] ?? 0);
			return ulp(first[axis] - 1);
		}
		case 'resample2d':
			return ulp(/linear/.test(buildSource) ? (dataType === 'float16' ? 10 : 84) : 0);
		case 'reduceMax':
		case 'reduceMin':
			return ulp(0);
		case 'reduceL1': case 'reduceL2': case 'reduceLogSum': case 'reduceLogSumExp':
		case 'reduceMean': case 'reduceProduct': case 'reduceSum': case 'reduceSumSquare': {
			const count = dimsOf(first, parseList(/axes:\s*\[([^\]]*)\]/)).reduce((total, dim) => total * dim, 1);
			const byOp = {
				reduceL2: count * 2 + 2, reduceLogSum: count + 18, reduceLogSumExp: count * 2 + 18,
				reduceMean: count + 2, reduceSumSquare: count * 2
			};
			return ulp(byOp[opName] ?? count);
		}
		default:
			return ulp(0);
	}
}

async function runSingleOperationTest(context, opName, testSpec, meta = {}, useInputTensors = true) {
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
		if (useInputTensors) {
			// WPT feeds data through graph inputs; Chromium returns wrong results for some ops on float16 constants (e.g. cast, slice, convTranspose2d).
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
	return compareWithTolerance(actual, expected, outputDescriptor.dataType, getOperationTolerance(opName, testSpec, outputDescriptor.dataType));
}

// Graph inputs first, then constants: some backends only accept constant operands (e.g. gather/scatter indices) and others mishandle them.
async function runOperationWithFallback(context, opName, testSpec, meta) {
	const failures = [];
	for (const useInputTensors of [true, false]) {
		const label = useInputTensors ? 'graph inputs' : 'constants';
		meta.devices = undefined;
		try {
			const result = await runSingleOperationTest(context, opName, testSpec, meta, useInputTensors);
			if (result.pass) {
				return { pass: true, note: failures.length ? ` with ${label} (failed with ${failures.join('; ')})` : '' };
			}
			failures.push(`${label}: ${result.message}`);
		} catch (error) {
			console.error(`Operation test failed for ${opName} using ${label}:`, error);
			failures.push(`${label}: ${error.message ?? 'Operation test failed.'}`);
		}
	}
	return { pass: false, message: failures.join(' | ') };
}

// A crashing op loses the context and the GPU process restarts, so retry createContext for a while before moving on.
async function recreateContext(device) {
	for (let attempt = 0; attempt < 5; attempt += 1) {
		try {
			return await navigator.ml.createContext({ deviceType: device });
		} catch (error) {
			console.warn(`Failed to recreate ${device} context (attempt ${attempt + 1}):`, error);
			await new Promise(resolve => setTimeout(resolve, 1500));
		}
	}
	return null;
}

async function runOperationTests(contextMap = {}) {
	const devices = ['gpu', 'cpu', 'npu'];
	const operationNames = Object.keys(operationTests);
	if (operationNames.length === 0) {
		console.warn('No operation tests registered.');
		return;
	}
	for (const device of devices) {
		let context = contextMap[device];
		for (const op of operationNames) {
			const meta = {};
			const withDevices = text => {
				const actual = Array.isArray(meta.devices) ? (meta.devices.join(', ') || 'none') : 'n/a';
				return `${text}\nExpected device: ${device}\ngraph.devices: ${actual}`;
			};
			if (!context) {
				setOperationStatus(device, op, 'na', withDevices(`WebNN ${device.toUpperCase()}: Not Supported - Context not available.`));
				continue;
			}
			const result = await runOperationWithFallback(context, op, operationTests[op], meta);
			if (typeof recordGraphDevices === 'function') {
				recordGraphDevices(device, op, meta.devices);
			}
			if (result.pass) {
				setOperationStatus(device, op, 'pass', withDevices(`WebNN ${device.toUpperCase()}: Passed${result.note}`));
			} else {
				setOperationStatus(device, op, 'fail', withDevices(`WebNN ${device.toUpperCase()}: Failed - ${result.message}`));
				if (/context is lost/i.test(result.message)) {
					context = (await recreateContext(device)) ?? context;
				}
			}
		}
	}
}
