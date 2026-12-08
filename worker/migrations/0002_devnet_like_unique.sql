CREATE UNIQUE INDEX swipes_devnet_wallet_mint ON swipes(wallet, mint) WHERE network = 'devnet';
