// Test-only speed setting; production defaults to 12 and rejects values below 10.
process.env.BCRYPT_ROUNDS = '4';
