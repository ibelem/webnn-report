(() => {
	if (typeof window === 'undefined') {
		return;
	}
	const spec = {
		inputs: {
			input: {
				descriptor: { dataType: 'float16', shape: [24] },
				data: [
									-2.402, -1.111, -0.4397, 1.818, 0.04092, 1.072, -2.41, -1.318,
									-1.301, -1.115, 1.891, -1.482, 1.848, -2.88, -1.67, -0.7266,
									-2.514, 1.977, 1.844, -0.793, 1.727, 2.006, 1.164, 2.422
								]
			}
		},
		build: (builder, { input }) => builder.cos(input),
		expected: {
			descriptor: { dataType: 'float16', shape: [24] },
			data: [
				-0.73876953125, 0.443359375, 0.90478515625, -0.2452392578125,
				0.9990234375, 0.47802734375, -0.744140625, 0.24951171875,
				0.266845703125, 0.43994140625, -0.314208984375, 0.08807373046875,
				-0.273681640625, -0.96630859375, -0.09912109375, 0.74755859375,
				-0.8095703125, -0.39501953125, -0.269287109375, 0.70166015625,
				-0.1551513671875, -0.421630859375, 0.3955078125, -0.751953125
			]
		}
	};
	const register = window.registerOperationTest;
	if (typeof register === 'function') {
		register('cos', spec);
		return;
	}
	const store = window.operationTests = window.operationTests || {};
	store.cos = spec;
})();