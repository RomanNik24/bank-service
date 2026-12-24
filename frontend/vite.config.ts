export default {
  server: {
    proxy: { "/api": process.env.BANK_PROXY || "http://127.0.0.1:58200" },
  },
};
