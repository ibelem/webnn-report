(() => {
	if (typeof window === 'undefined') {
		return;
	}
	const spec = {
		inputs: {
			input: {
				descriptor: { dataType: 'float16', shape: [24] },
				data: [
									-1.932, -1.549, -2.914, -0.2247, -0.2673, -1.939, 2.398, 2.86,
									2.318, -1.252, 3.05, -3.027, -0.1329, -1.979, -0.615, 0.8613,
									-2.92, -1.326, -0.4004, -0.6274, -2.88, 0.8613, -0.1504, 2.234
								]
			}
		},
		build: (builder, { input }) => builder.sin(input),
		expected: {
			descriptor: { dataType: 'float16', shape: [24] },
			data: [
				-0.935546875, -0.99951171875, -0.2254638671875,
				-0.2227783203125, -0.26416015625, -0.9326171875, 0.6767578125,
				0.278564453125, 0.7333984375, -0.94970703125, 0.0906982421875,
				-0.114013671875, -0.1324462890625, -0.91796875, -0.5771484375,
				0.7587890625, -0.219970703125, -0.97021484375, -0.3896484375,
				-0.5869140625, -0.257568359375, 0.7587890625, -0.14990234375,
				0.7880859375
			]
		}
	};
	const register = window.registerOperationTest;
	if (typeof register === 'function') {
		register('sin', spec);
		return;
	}
	const store = window.operationTests = window.operationTests || {};
	store.sin = spec;
})();