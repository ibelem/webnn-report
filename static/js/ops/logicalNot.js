(() => {
	if (typeof window === 'undefined') {
		return;
	}
	const spec = {
		inputs: {
                        input: {
                                descriptor: { dataType: 'uint8', shape: [24] },
                                data: [
                                        204, 130, 90, 0, 147, 42, 10, 18, 13, 235, 0, 233,
                                        53, 83, 9, 254, 69, 56, 219, 109, 171, 0, 228, 135
                                ]
                        }
                },
                build: (builder, { input }) => builder.logicalNot(input),
		expected: {
                        descriptor: { dataType: 'uint8', shape: [24] },
                        data: [
                                0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0,
                                0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0
                        ]
                }
        };
	const register = window.registerOperationTest;
	if (typeof register === 'function') {
		register('logicalNot', spec);
		return;
	}
	const store = window.operationTests = window.operationTests || {};
	store.logicalNot = spec;
})();