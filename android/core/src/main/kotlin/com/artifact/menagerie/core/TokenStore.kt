package com.artifact.menagerie.core

data class Tokens(val access: String, val refresh: String, val expiresAtMillis: Long)

/** Where the tokens live; the app backs it with EncryptedSharedPreferences. */
interface TokenStore {
    fun load(): Tokens?
    fun save(tokens: Tokens)
    fun clear()
}

class MemoryTokenStore(private var tokens: Tokens? = null) : TokenStore {
    override fun load(): Tokens? = tokens
    override fun save(tokens: Tokens) { this.tokens = tokens }
    override fun clear() { tokens = null }
}
