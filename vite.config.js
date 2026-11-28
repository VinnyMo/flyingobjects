export default { server: { proxy: { "/api": "http://127.0.0.1:" + (process.env.DEV_API_PORT || "4763") } } };
