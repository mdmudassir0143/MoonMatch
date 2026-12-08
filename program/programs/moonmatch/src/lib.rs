use anchor_lang::prelude::*;

declare_id!("6d11ECzTs4nAueug1njiebh5AT17tao4DfDTekE1uuU9");

pub const KIND_LIKE: u8 = 0;
pub const KIND_SUPER: u8 = 1;

#[program]
pub mod moonmatch {
    use super::*;

    pub fn init_profile(ctx: Context<InitProfile>) -> Result<()> {
        let profile = &mut ctx.accounts.profile;
        profile.user = ctx.accounts.user.key();
        profile.likes = 0;
        profile.supers = 0;
        profile.created_at = Clock::get()?.unix_timestamp;
        profile.bump = ctx.bumps.profile;
        Ok(())
    }

    pub fn like(ctx: Context<LikeToken>, kind: u8) -> Result<()> {
        require!(kind == KIND_LIKE || kind == KIND_SUPER, MoonmatchError::InvalidKind);
        let clock = Clock::get()?;

        let like = &mut ctx.accounts.like;
        like.user = ctx.accounts.user.key();
        like.mint = ctx.accounts.mint.key();
        like.kind = kind;
        like.slot = clock.slot;
        like.timestamp = clock.unix_timestamp;
        like.bump = ctx.bumps.like;

        let profile = &mut ctx.accounts.profile;
        profile.likes = profile.likes.saturating_add(1);
        if kind == KIND_SUPER {
            profile.supers = profile.supers.saturating_add(1);
        }

        emit!(Liked {
            user: like.user,
            mint: like.mint,
            kind,
            timestamp: like.timestamp,
        });
        Ok(())
    }

    pub fn upgrade_to_super(ctx: Context<UpgradeToSuper>) -> Result<()> {
        let like = &mut ctx.accounts.like;
        require_keys_eq!(like.user, ctx.accounts.user.key(), MoonmatchError::NotOwner);
        require!(like.kind == KIND_LIKE, MoonmatchError::AlreadySuper);
        like.kind = KIND_SUPER;

        let profile = &mut ctx.accounts.profile;
        profile.supers = profile.supers.saturating_add(1);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitProfile<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(
        init,
        payer = user,
        space = 8 + Profile::INIT_SPACE,
        seeds = [b"profile", user.key().as_ref()],
        bump
    )]
    pub profile: Account<'info, Profile>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct LikeToken<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    /// CHECK: only its address is used (PDA seed + stored in Like); never read or written.
    pub mint: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [b"profile", user.key().as_ref()],
        bump = profile.bump
    )]
    pub profile: Account<'info, Profile>,
    #[account(
        init,
        payer = user,
        space = 8 + Like::INIT_SPACE,
        seeds = [b"like", user.key().as_ref(), mint.key().as_ref()],
        bump
    )]
    pub like: Account<'info, Like>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpgradeToSuper<'info> {
    pub user: Signer<'info>,
    /// CHECK: only its address is used as a PDA seed.
    pub mint: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [b"profile", user.key().as_ref()],
        bump = profile.bump
    )]
    pub profile: Account<'info, Profile>,
    #[account(
        mut,
        seeds = [b"like", user.key().as_ref(), mint.key().as_ref()],
        bump = like.bump
    )]
    pub like: Account<'info, Like>,
}

#[account]
#[derive(InitSpace)]
pub struct Profile {
    pub user: Pubkey,
    pub likes: u32,
    pub supers: u32,
    pub created_at: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Like {
    pub user: Pubkey,
    pub mint: Pubkey,
    pub kind: u8,
    pub slot: u64,
    pub timestamp: i64,
    pub bump: u8,
}

#[event]
pub struct Liked {
    pub user: Pubkey,
    pub mint: Pubkey,
    pub kind: u8,
    pub timestamp: i64,
}

#[error_code]
pub enum MoonmatchError {
    #[msg("kind must be 0 (like) or 1 (super)")]
    InvalidKind,
    #[msg("like is already a super like")]
    AlreadySuper,
    #[msg("like does not belong to the signer")]
    NotOwner,
}
