package com.artifact.menagerie

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.artifact.menagerie.core.NotSignedInException
import com.artifact.menagerie.core.OAuthException
import com.artifact.menagerie.core.Person
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

sealed interface HomeState {
    data object Busy : HomeState
    data class SignedOut(val error: String? = null) : HomeState
    data class SignedIn(val person: Person) : HomeState
}

class HomeViewModel(application: Application) : AndroidViewModel(application) {
    private val api get() = Menagerie.api(getApplication())
    private val tokens get() = Menagerie.tokens(getApplication())
    private val _state = MutableStateFlow<HomeState>(HomeState.Busy)
    val state: StateFlow<HomeState> = _state

    init { load() }

    fun load() {
        viewModelScope.launch(Dispatchers.IO) {
            _state.value = try {
                HomeState.SignedIn(api.me())
            } catch (e: NotSignedInException) {
                HomeState.SignedOut()
            } catch (e: Exception) {
                HomeState.SignedOut(e.message)
            }
        }
    }

    /** Starts a sign-in and returns the consent URL for the Custom Tab. */
    fun beginSignIn(): String {
        val auth = Menagerie.oauth.begin()
        tokens.savePending(auth)
        return auth.url
    }

    /** The App Link return: `code` and `state`, or `error` when consent was refused. */
    fun completeSignIn(code: String?, state: String?, error: String?) {
        if (error != null || code == null) {
            _state.value = HomeState.SignedOut(error ?: "No code returned")
            return
        }
        val verifier = tokens.takePending(state)
        if (verifier == null) {
            _state.value = HomeState.SignedOut("The sign-in did not match the one started here")
            return
        }
        _state.value = HomeState.Busy
        viewModelScope.launch(Dispatchers.IO) {
            try {
                tokens.save(Menagerie.oauth.exchange(code, verifier))
                _state.value = HomeState.SignedIn(api.me())
            } catch (e: OAuthException) {
                _state.value = HomeState.SignedOut(e.message)
            } catch (e: Exception) {
                _state.value = HomeState.SignedOut(e.message)
            }
        }
    }

    fun signOut() {
        _state.value = HomeState.Busy
        viewModelScope.launch(Dispatchers.IO) {
            api.signOut()
            _state.value = HomeState.SignedOut()
        }
    }
}
