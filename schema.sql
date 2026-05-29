CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    api_key VARCHAR(255) UNIQUE NOT NULL,
    credits INT DEFAULT 100,
    tier VARCHAR(50) DEFAULT 'free'
);

-- Seed user query to insert a test API key token
INSERT INTO users (api_key, credits, tier)
VALUES ('test_key_abc123', 100, 'free')
ON CONFLICT (api_key) DO NOTHING;
